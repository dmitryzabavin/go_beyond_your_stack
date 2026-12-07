import { describe, expect, it } from "vitest";
import { analyzeGaps } from "../../src/domain/gap.ts";
import { buildPath } from "../../src/domain/path.ts";
import type { Profile } from "../../src/domain/profile.ts";
import { nextStep, replan, setStepStatus, StepNotFoundError } from "../../src/domain/progress.ts";
import { SkillGraph } from "../../src/domain/skill-graph.ts";
import { loadEnrichedGraph } from "../../src/graph/load.ts";
import { fixtureGraph, GIT, JS, NEXT, profile, REACT, SQL, TS } from "./fixture.ts";

const g = fixtureGraph();
const now = new Date("2026-12-07T12:00:00.000Z");
const order = (p: Profile) => p.path!.steps.map((s) => s.skillId);
const frontend = (patch: Partial<Profile> = {}) =>
  profile({ goal: { kind: "role", roleId: "frontend", targetGrade: "middle" }, ...patch });

describe("buildPath", () => {
  it("orders prerequisites first, then by goal weight", () => {
    const path = buildPath(g, analyzeGaps(g, frontend()), null, now);
    const ids = path.steps.map((s) => s.skillId);
    // JS (0.9) and Git (0.85) are ready first; React before Next.js; TS after JS
    expect(ids).toEqual([JS, GIT, REACT, TS, NEXT]);
    expect(path.steps.find((s) => s.skillId === NEXT)?.prerequisites).toEqual([REACT]);
  });
});

describe("progress", () => {
  it("next step is the first open step whose prerequisites are done", () => {
    let p = replan(g, frontend(), "goal set", now).profile;
    expect(nextStep(p.path)?.skillId).toBe(JS);
    p = setStepStatus(p, JS, "done");
    expect(nextStep(p.path)?.skillId).toBe(GIT);
  });

  it("marking a step done raises the profile grade", () => {
    let p = replan(g, frontend(), "goal set", now).profile;
    p = setStepStatus(p, JS, "done");
    expect(p.skills).toContainEqual({ skillId: JS, grade: "middle" });
  });

  it("rejects unknown steps", () => {
    const p = replan(g, frontend(), "goal set", now).profile;
    expect(() => setStepStatus(p, SQL, "done")).toThrow(StepNotFoundError);
  });
});

describe("replan", () => {
  it("records the first build in history", () => {
    const { profile: p, change } = replan(g, frontend(), "goal set", now);
    expect(change?.added).toEqual(order(p));
    expect(p.history).toHaveLength(1);
  });

  it("keeps done steps and reports what changed when the goal changes", () => {
    let p = replan(g, frontend(), "goal set", now).profile;
    p = setStepStatus(p, JS, "done");
    p = setStepStatus(p, GIT, "in_progress");
    p = { ...p, goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" } };
    const { profile: after, change } = replan(g, p, "goal changed", now);

    expect(order(after)).toEqual([JS, REACT, NEXT]);
    expect(after.path!.steps[0]).toMatchObject({ skillId: JS, status: "done", obsolete: false });
    expect(change).toMatchObject({ added: [], removed: [GIT, TS], keptDone: [JS] });
    expect(after.history).toHaveLength(2);
  });

  it("marks done steps the new goal no longer needs as obsolete", () => {
    let p = replan(g, frontend(), "goal set", now).profile;
    p = setStepStatus(p, GIT, "done");
    p = { ...p, goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" } };
    const after = replan(g, p, "goal changed", now).profile;
    expect(after.path!.steps.find((s) => s.skillId === GIT)).toMatchObject({ status: "done", obsolete: true });
  });

  it("does not record a change when nothing changed", () => {
    const p = replan(g, frontend(), "goal set", now).profile;
    const { change, profile: same } = replan(g, p, "no-op", now);
    expect(change).toBeNull();
    expect(same.history).toHaveLength(1);
  });
});

describe("real graph: back-end developer -> systems analyst (middle)", () => {
  it("builds a sensible path", async () => {
    const graph = new SkillGraph((await loadEnrichedGraph())!);
    const id = (name: string) => graph.nodes.find((n) => n.name === name)!.id;
    const p = profile({
      skills: ["Python", "SQL", "Docker", "Git", "PostgreSQL", "REST API", "API", "Linux"].map((n) => ({
        skillId: id(n),
        grade: "middle" as const,
      })),
      goal: { kind: "role", roleId: "systems-analyst", targetGrade: "middle" },
    });
    const { profile: after, analysis } = replan(graph, p, "goal set", now);
    const names = after.path!.steps.map((s) => graph.name(s.skillId));
    expect(names).toEqual(expect.arrayContaining(["Requirements Engineering", "UML", "BPMN", "Business Process Modeling"]));
    expect(names).not.toContain("Python");
    expect(names.indexOf("Business Process Modeling")).toBeLessThan(names.indexOf("BPMN"));
    expect(analysis.satisfied.map((s) => graph.name(s.skillId))).toEqual(expect.arrayContaining(["SQL", "API"]));
  });
});
