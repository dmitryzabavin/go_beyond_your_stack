import { describe, expect, it } from "vitest";
import { topoSort } from "../src/graph/dag.ts";
import { GraphIntegrityError, loadBaseSkills, loadEnrichedGraph, parseBaseSkills } from "../src/graph/load.ts";

describe("loadEnrichedGraph (committed overlay)", () => {
  it("validates and keeps every starter node and parent link", async () => {
    const g = await loadEnrichedGraph();
    expect(g).not.toBeNull();
    const base = await loadBaseSkills();
    const ids = new Set(g!.nodes.map((n) => n.id));
    expect(base.every((b) => ids.has(b.id))).toBe(true);
    const taxonomy = g!.edges.filter((e) => e.type === "taxonomy" && e.source === "starter");
    expect(taxonomy).toHaveLength(60);
  });

  it("has acyclic requires edges with key prerequisites", async () => {
    const g = (await loadEnrichedGraph())!;
    const requires = g.edges.filter((e) => e.type === "requires");
    expect(topoSort(g.nodes.map((n) => n.id), requires).ok).toBe(true);
    const has = (from: number, to: number) => requires.some((e) => e.from === from && e.to === to);
    expect(has(26, 7)).toBe(true); // TypeScript -> JavaScript
    expect(has(113, 9)).toBe(true); // Next.js -> React.js
    expect(has(88, 13)).toBe(true); // Kubernetes -> Docker
  });

  it("has a profile for every goal role, including analysts", async () => {
    const g = (await loadEnrichedGraph())!;
    expect(g.roles).toHaveLength(17);
    expect(g.roles.find((r) => r.id === "systems-analyst")?.skills.length).toBeGreaterThan(5);
  });
});

describe("loadBaseSkills", () => {
  it("loads the starter graph", async () => {
    const skills = await loadBaseSkills();
    expect(skills).toHaveLength(100);
    expect(skills.filter((s) => s.parent_id !== null)).toHaveLength(60);
  });

  it("resolves parents declared later in the array (Power Platform -> MS 365)", async () => {
    const skills = await loadBaseSkills();
    const platform = skills.find((s) => s.name === "Microsoft Power Platform");
    expect(platform?.parent_id).toBe(743);
    expect(skills.some((s) => s.id === 743)).toBe(true);
  });
});

describe("parseBaseSkills", () => {
  it("rejects unknown parents", () => {
    expect(() => parseBaseSkills([{ id: 1, name: "A", parent_id: 2 }])).toThrow(GraphIntegrityError);
  });

  it("rejects duplicate ids", () => {
    const dup = [
      { id: 1, name: "A", parent_id: null },
      { id: 1, name: "B", parent_id: null },
    ];
    expect(() => parseBaseSkills(dup)).toThrow(/duplicate/);
  });
});
