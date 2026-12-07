import { describe, expect, it } from "vitest";
import { breakCycles, findCycle, topoSort, transitiveReduction } from "../src/graph/dag.ts";

describe("transitiveReduction", () => {
  it("drops shortcuts implied by longer paths", () => {
    // Next.js -> React -> JavaScript, and Next.js -> JavaScript is redundant
    const edges = [
      { from: 113, to: 9 },
      { from: 9, to: 7 },
      { from: 113, to: 7 },
      { from: 26, to: 7 },
    ];
    const { kept, redundant } = transitiveReduction(edges);
    expect(redundant).toEqual([{ from: 113, to: 7 }]);
    expect(kept).toHaveLength(3);
  });

  it("keeps parallel independent prerequisites", () => {
    const edges = [
      { from: 1, to: 2 },
      { from: 1, to: 3 },
    ];
    expect(transitiveReduction(edges).redundant).toEqual([]);
  });
});

describe("topoSort", () => {
  it("puts dependencies before dependents", () => {
    // 3 needs 2, 2 needs 1
    const res = topoSort([3, 2, 1], [
      { from: 3, to: 2 },
      { from: 2, to: 1 },
    ]);
    expect(res).toEqual({ ok: true, order: [1, 2, 3] });
  });

  it("is deterministic for independent nodes", () => {
    expect(topoSort([5, 4, 9], [])).toEqual({ ok: true, order: [4, 5, 9] });
  });

  it("reports nodes stuck in a cycle", () => {
    const res = topoSort([1, 2, 3], [
      { from: 1, to: 2 },
      { from: 2, to: 1 },
    ]);
    expect(res).toEqual({ ok: false, cycleNodes: [1, 2] });
  });
});

describe("findCycle / breakCycles", () => {
  const edges = [
    { from: 1, to: 2, confidence: 0.9 },
    { from: 2, to: 3, confidence: 0.6 },
    { from: 3, to: 1, confidence: 0.8 },
    { from: 4, to: 1, confidence: 0.7 },
  ];

  it("finds a cycle", () => {
    expect(findCycle(edges)).toHaveLength(3);
    expect(findCycle(edges.slice(0, 2))).toBeNull();
  });

  it("drops the weakest edge of each cycle", () => {
    const { kept, dropped } = breakCycles(edges, (e) => e.confidence);
    expect(dropped).toEqual([{ from: 2, to: 3, confidence: 0.6 }]);
    expect(kept).toHaveLength(3);
    expect(findCycle(kept)).toBeNull();
  });
});
