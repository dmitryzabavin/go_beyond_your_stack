import { describe, expect, it } from "vitest";
import { analyzeGaps, requiredGrade } from "../../src/domain/gap.ts";
import { fixtureGraph, GIT, JS, NEXT, profile, REACT, SQL, TS } from "./fixture.ts";

const ids = (items: { skillId: number }[]) => items.map((i) => i.skillId);

describe("requiredGrade", () => {
  it("scales with how central the skill is", () => {
    expect(requiredGrade(0.9, "senior")).toBe("senior");
    expect(requiredGrade(0.6, "senior")).toBe("middle");
    expect(requiredGrade(0.35, "senior")).toBe("junior");
    expect(requiredGrade(0.6, "junior")).toBe("junior"); // never below junior
  });
});

describe("analyzeGaps", () => {
  const g = fixtureGraph();

  it("returns nothing without a goal", () => {
    expect(analyzeGaps(g, profile())).toEqual({ gaps: [], satisfied: [] });
  });

  it("lists role skills the profile lacks, with required grades", () => {
    const p = profile({ skills: [{ skillId: JS, grade: "middle" }], goal: { kind: "role", roleId: "frontend", targetGrade: "middle" } });
    const { gaps, satisfied } = analyzeGaps(g, p);
    expect(ids(satisfied)).toEqual([JS]);
    expect(gaps.map((x) => [x.skillId, x.requiredGrade])).toEqual([
      [GIT, "middle"],
      [REACT, "junior"],
      [TS, "junior"],
      [NEXT, "junior"],
    ]);
    expect(ids(gaps)).not.toContain(SQL); // weight 0.2 < MIN_ROLE_WEIGHT
  });

  it("pulls in missing prerequisites with the reason", () => {
    const p = profile({ goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" } });
    const { gaps } = analyzeGaps(g, p);
    expect(ids(gaps).sort()).toEqual([JS, REACT, NEXT].sort());
    expect(gaps.find((x) => x.skillId === REACT)?.reasons).toEqual([{ kind: "prerequisite", of: NEXT }]);
  });

  it("stops at prerequisites the user already knows", () => {
    const p = profile({
      skills: [{ skillId: REACT, grade: "junior" }],
      goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" },
    });
    const { gaps, satisfied } = analyzeGaps(g, p);
    expect(ids(gaps)).toEqual([NEXT]);
    expect(ids(satisfied)).toEqual([REACT]); // known prerequisite, JavaScript is not explored
  });

  it("does not resurface removed prerequisites", () => {
    const p = profile({
      goal: { kind: "stack", label: "Next.js", skillIds: [NEXT], targetGrade: "middle" },
      gapOverrides: { add: [], remove: [REACT] },
    });
    expect(ids(analyzeGaps(g, p).gaps)).toEqual([NEXT]);
  });

  it("applies manual additions and removals", () => {
    const p = profile({
      goal: { kind: "role", roleId: "frontend", targetGrade: "middle" },
      gapOverrides: { add: [SQL], remove: [GIT] },
    });
    const { gaps } = analyzeGaps(g, p);
    expect(ids(gaps)).toContain(SQL);
    expect(ids(gaps)).not.toContain(GIT);
    expect(gaps.find((x) => x.skillId === SQL)?.reasons).toEqual([{ kind: "manual" }]);
  });
});
