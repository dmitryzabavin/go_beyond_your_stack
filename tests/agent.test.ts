import { describe, expect, it } from "vitest";
import { AgentService } from "../src/agent/agent-service.ts";
import { replan } from "../src/domain/progress.ts";
import { fixtureGraph, NEXT, profile, REACT, TS } from "./domain/fixture.ts";
import { FakeLlm, timingOutLlm } from "./fakes.ts";

const g = fixtureGraph();

describe("interpretGoal", () => {
  it("uses the LLM answer when it maps to known ids", async () => {
    const llm = new FakeLlm(() => ({ kind: "role", roleId: "frontend", targetGrade: "senior", explanation: "front-end role" }));
    const r = await new AgentService(g, llm).interpretGoal("I want to be a senior front-end dev");
    expect(r).toMatchObject({ source: "llm", data: { goal: { kind: "role", roleId: "frontend", targetGrade: "senior" } } });
  });

  it("drops unknown ids and keeps known ones", async () => {
    const llm = new FakeLlm(() => ({ kind: "stack", skillIds: [NEXT, 99999], label: "Next", targetGrade: "middle" }));
    const r = await new AgentService(g, llm).interpretGoal("learn next.js");
    expect(r).toMatchObject({ source: "llm", data: { goal: { kind: "stack", skillIds: [NEXT] }, droppedIds: 1 } });
  });

  it("falls back when the LLM answer is useless", async () => {
    const llm = new FakeLlm(() => ({ kind: "stack", skillIds: [424242] }));
    const r = await new AgentService(g, llm).interpretGoal("learn Next.js and TypeScript");
    expect(r.source).toBe("fallback");
    expect(r).toMatchObject({ fallbackReason: "invalid_output" });
    expect(r.data.goal).toMatchObject({ kind: "stack" });
    if (r.data.goal?.kind === "stack") expect(r.data.goal.skillIds).toEqual(expect.arrayContaining([NEXT, TS]));
  });

  it("falls back on timeouts and matches roles by keywords", async () => {
    const logs: string[] = [];
    const r = await new AgentService(g, timingOutLlm, (m) => logs.push(m)).interpretGoal("become a senior front-end developer");
    expect(r).toMatchObject({ source: "fallback", fallbackReason: "timeout", data: { goal: { kind: "role", roleId: "frontend", targetGrade: "senior" } } });
    expect(logs[0]).toContain("timeout");
  });

  it("the fallback switch forces the fallback without calling the LLM", async () => {
    const llm = new FakeLlm(() => ({ kind: "role", roleId: "frontend" }));
    const agent = new AgentService(g, llm);
    agent.setMode("fallback");
    const r = await agent.interpretGoal("front-end");
    expect(r).toMatchObject({ source: "fallback", fallbackReason: "disabled" });
    expect(llm.calls).toHaveLength(0);
  });
});

describe("coach and explain", () => {
  const p = replan(g, profile({ goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" } }), "goal set").profile;
  const step = p.path!.steps.find((s) => s.skillId === REACT)!;

  it("coach returns the LLM plan and caches it", async () => {
    const llm = new FakeLlm(() => ({ summary: "s", learn: ["a", "b"], miniProject: "m", checkQuestion: "q" }));
    const agent = new AgentService(g, llm);
    expect((await agent.coach(p, step)).source).toBe("llm");
    expect((await agent.coach(p, step)).source).toBe("llm");
    expect(llm.calls).toHaveLength(1);
  });

  it("coach asks the LLM again when asked for a fresh note or when the profile's skills change", async () => {
    let n = 0;
    const llm = new FakeLlm(() => ({ summary: `note ${++n}`, learn: ["a", "b"], miniProject: "m", checkQuestion: "q" }));
    const agent = new AgentService(g, llm);
    expect((await agent.coach(p, step)).data.summary).toBe("note 1");
    expect((await agent.coach(p, step, { fresh: true })).data.summary).toBe("note 2");
    expect((await agent.coach(p, step)).data.summary).toBe("note 2"); // the fresh answer replaced the cached one
    const learnedTs = { ...p, skills: [...p.skills, { skillId: TS, grade: "junior" as const }] };
    expect((await agent.coach(learnedTs, step)).data.summary).toBe("note 3");
    expect(llm.calls).toHaveLength(3);
  });

  it("coach fallback explains the step from graph data", async () => {
    const r = await new AgentService(g, timingOutLlm).coach(p, step);
    expect(r.source).toBe("fallback");
    expect(r.data.summary).toContain("Next.js builds on it");
    expect(r.data.learn.join(" ")).toContain("JavaScript");
  });

  it("explain fallback describes the diff", async () => {
    const r = await new AgentService(g, timingOutLlm).explainChange(p, p.history[0]!);
    expect(r).toMatchObject({ source: "fallback" });
    expect(r.data).toContain("New steps: JavaScript, React.js and Next.js.");
  });
});

describe("coach grounded in node content", () => {
  const p = replan(g, profile({ goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" } }), "goal set").profile;
  const react = p.path!.steps.find((s) => s.skillId === REACT)!;
  const next = p.path!.steps.find((s) => s.skillId === NEXT)!;

  it("fallback uses the task for the step's grade, the questions and the verified links", async () => {
    const r = await new AgentService(g, timingOutLlm).coach(p, { ...react, targetGrade: "middle" });
    expect(r.data.miniProject).toBe("Build a todo app with routing.");
    expect(r.data.learn).toContain("Be ready to answer: What are hooks?");
    expect(r.data.resources.map((x) => x.url)).toEqual(["https://react.dev/learn"]);
  });

  it("fallback still works for nodes without content", async () => {
    const r = await new AgentService(g, timingOutLlm).coach(p, next);
    expect(r.data.resources).toEqual([]);
    expect(r.data.summary).toContain("Next.js");
  });

  it("LLM coach gets the content as grounding, and links come only from the graph", async () => {
    const llm = new FakeLlm(() => ({ summary: "s", learn: ["a", "b"], miniProject: "m", checkQuestion: "q", resources: [{ title: "x", url: "https://invented.example", kind: "docs" }] }));
    const r = await new AgentService(g, llm).coach(p, react);
    expect(llm.calls[0]?.user).toContain("Build a");
    expect(llm.calls[0]?.user).not.toContain("https://");
    expect(r.data.resources.map((x) => x.url)).toEqual(["https://react.dev/learn"]);
  });
});
