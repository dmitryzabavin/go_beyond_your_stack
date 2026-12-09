import type { FastifyInstance } from "fastify";
import { beforeEach, describe, expect, it } from "vitest";
import { AgentService } from "../src/agent/agent-service.ts";
import { ProfileService, type ProfileView } from "../src/app/profile-service.ts";
import { buildApp } from "../src/server/app.ts";
import { InMemoryProfileRepository } from "../src/storage/profile-repository.ts";
import { fixtureGraph, GIT, JS, NEXT, REACT, SQL } from "./domain/fixture.ts";
import { timingOutLlm } from "./fakes.ts";

let app: FastifyInstance;
beforeEach(async () => {
  const graph = fixtureGraph();
  app = await buildApp({
    graph,
    profiles: new ProfileService(graph, new InMemoryProfileRepository()),
    agent: new AgentService(graph, timingOutLlm),
  });
});

const create = async (): Promise<ProfileView> =>
  (
    await app.inject({
      method: "POST",
      url: "/api/profiles",
      payload: {
        name: "Alex",
        experienceYears: 4,
        skills: [{ skillId: JS, grade: "middle" }],
        goal: { kind: "role", roleId: "frontend", targetGrade: "middle" },
      },
    })
  ).json();

describe("profiles API", () => {
  it("creates a profile with gaps, a path and the next step", async () => {
    const view = await create();
    expect(view.profile.id).toBeTruthy();
    expect(view.gaps.map((x) => x.skillId)).toContain(REACT);
    expect(view.nextStep?.skillId).toBe(GIT);
    expect(view.change?.cause).toBe("profile created");
  });

  it("validates input shape (400) and references (422)", async () => {
    const bad = await app.inject({ method: "POST", url: "/api/profiles", payload: { name: "" } });
    expect(bad.statusCode).toBe(400);
    const unknown = await app.inject({
      method: "POST",
      url: "/api/profiles",
      payload: { name: "X", experienceYears: 1, skills: [{ skillId: 999, grade: "junior" }], goal: null },
    });
    expect(unknown.statusCode).toBe(422);
    expect((await app.inject({ method: "GET", url: "/api/profiles/nope" })).statusCode).toBe(404);
  });

  it("edits the gap list and replans", async () => {
    const { profile } = await create();
    const res = await app.inject({
      method: "PUT",
      url: `/api/profiles/${profile.id}/gap-overrides`,
      payload: { add: [SQL], remove: [GIT] },
    });
    const view: ProfileView = res.json();
    expect(view.gaps.map((x) => x.skillId)).toContain(SQL);
    expect(view.change).toMatchObject({ added: [SQL], removed: [GIT] });
    expect(view.change?.cause).toContain("added SQL");
  });

  it("marks a step done, moves to the next step and records the goal change", async () => {
    const { profile } = await create();
    const done: ProfileView = (
      await app.inject({ method: "PATCH", url: `/api/profiles/${profile.id}/path/steps/${GIT}`, payload: { status: "done" } })
    ).json();
    expect(done.nextStep?.skillId).toBe(REACT);
    expect(done.profile.skills).toContainEqual({ skillId: GIT, grade: "middle" });

    const changed: ProfileView = (
      await app.inject({
        method: "PUT",
        url: `/api/profiles/${profile.id}`,
        payload: { ...done.profile, goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" } },
      })
    ).json();
    expect(changed.change?.cause).toBe("goal changed to Next.js (middle)");
    expect(changed.profile.path?.steps[0]).toMatchObject({ skillId: GIT, status: "done", obsolete: true });
  });
});

describe("applying an interpreted goal", () => {
  it("sets the goal and adds the extra skills as manual gaps in one change", async () => {
    const { profile } = await create();
    const res = await app.inject({
      method: "POST",
      url: `/api/profiles/${profile.id}/goal`,
      payload: { goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" }, extraSkillIds: [SQL] },
    });
    const view: ProfileView = res.json();
    expect(view.profile.gapOverrides.add).toEqual([SQL]);
    expect(view.gaps.find((g) => g.skillId === SQL)?.reasons).toContainEqual({ kind: "manual" });
    expect(view.change?.cause).toBe("goal changed to Next.js (middle); added SQL");
  });
});

describe("agent API", () => {
  it("always answers, with the fallback marked", async () => {
    const res = await app.inject({ method: "POST", url: "/api/agent/interpret-goal", payload: { text: "learn Next.js" } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ source: "fallback", fallbackReason: "timeout" });
  });

  it("explains a change and stores the explanation", async () => {
    const { profile } = await create();
    const changeId = profile.history[0]!.id;
    const res = await app.inject({ method: "POST", url: `/api/profiles/${profile.id}/history/${changeId}/explain` });
    expect(res.json().source).toBe("fallback");
    const stored: ProfileView = (await app.inject({ method: "GET", url: `/api/profiles/${profile.id}` })).json();
    expect(stored.profile.history[0]?.explanation?.source).toBe("fallback");
  });

  it("coaches a step; ?fresh=true is accepted, other values are rejected", async () => {
    const { profile } = await create();
    const url = `/api/profiles/${profile.id}/path/steps/${profile.path!.steps[0]!.skillId}/coach`;
    expect((await app.inject({ method: "GET", url })).json().source).toBe("fallback");
    expect((await app.inject({ method: "GET", url: `${url}?fresh=true` })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: `${url}?fresh=maybe` })).statusCode).toBe(400);
  });

  it("switches between LLM and fallback", async () => {
    const res = await app.inject({ method: "PUT", url: "/api/agent/mode", payload: { mode: "fallback" } });
    expect(res.json().mode).toBe("fallback");
    const r = await app.inject({ method: "POST", url: "/api/agent/interpret-goal", payload: { text: "learn Next.js" } });
    expect(r.json()).toMatchObject({ source: "fallback", fallbackReason: "disabled" });
    const bad = await app.inject({ method: "PUT", url: "/api/agent/mode", payload: { mode: "simulated_outage" } });
    expect(bad.statusCode).toBe(400);
  });
});

describe("learning content and the optional quiz", () => {
  it("serves content without quiz answers", async () => {
    const res = await app.inject({ method: "GET", url: `/api/skills/${REACT}/content` });
    expect(res.statusCode).toBe(200);
    expect(res.json().quiz[0]).toEqual({ question: "Hooks run in…", options: ["any order", "the same order every render", "classes only"] });
    expect((await app.inject({ method: "GET", url: `/api/skills/${GIT}/content` })).statusCode).toBe(404);
    const list = (await app.inject({ method: "GET", url: "/api/skills" })).json();
    expect(list.find((s: { id: number }) => s.id === REACT)).toMatchObject({ hasContent: true });
    expect(list.find((s: { id: number }) => s.id === REACT).content).toBeUndefined();
  });

  it("scores a quiz, stores the result on the step and keeps it through replans", async () => {
    const { profile } = await create();
    const res = await app.inject({
      method: "POST",
      url: `/api/profiles/${profile.id}/path/steps/${REACT}/quiz`,
      payload: { answers: [1, 0] },
    });
    const body = res.json();
    expect(body.result).toMatchObject({ score: 1, total: 2, items: [{ correct: true }, { correct: false, answer: 1 }] });
    const step = (v: ProfileView) => v.profile.path?.steps.find((s) => s.skillId === REACT);
    expect(step(body.view)?.quiz).toMatchObject({ score: 1, total: 2 });
    expect(step(body.view)?.status).toBe("todo"); // the quiz never blocks or completes a step

    const replanned: ProfileView = (
      await app.inject({ method: "PUT", url: `/api/profiles/${profile.id}/gap-overrides`, payload: { add: [SQL], remove: [] } })
    ).json();
    expect(step(replanned)?.quiz).toMatchObject({ score: 1, total: 2 });
  });
});
