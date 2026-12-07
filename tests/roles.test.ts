import { describe, expect, it } from "vitest";
import { mergeRoleSkills } from "../src/graph/roles.ts";

describe("mergeRoleSkills", () => {
  it("keeps the strongest weight and every source", () => {
    const merged = mergeRoleSkills([
      { skillId: 92, weight: 0.73, source: "so-survey-2025" },
      { skillId: 92, weight: 0.6, source: "onet-31.0" },
      { skillId: 100001, weight: 0.9, source: "curated" },
      { skillId: 75, weight: 0.6, source: "onet-31.0" },
    ]);
    expect(merged).toEqual([
      { skillId: 100001, weight: 0.9, sources: ["curated"] },
      { skillId: 92, weight: 0.73, sources: ["onet-31.0", "so-survey-2025"] },
      { skillId: 75, weight: 0.6, sources: ["onet-31.0"] },
    ]);
  });

  it("clamps weights to 0..1", () => {
    expect(mergeRoleSkills([{ skillId: 1, weight: 1.4, source: "x" }])[0]?.weight).toBe(1);
  });
});
