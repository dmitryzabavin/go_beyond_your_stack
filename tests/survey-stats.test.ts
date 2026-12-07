import { describe, expect, it } from "vitest";
import {
  addRespondent,
  emptyCounts,
  pairKey,
  relatedEdges,
  roleProfile,
  type Respondent,
} from "../src/graph/survey-stats.ts";

// skills: 1 = JS, 2 = React, 3 = Python, 4 = SQL
const r = (devType: string, ...skills: number[]): Respondent => ({ devTypes: [devType], skills: new Set(skills) });
const sample = [
  r("front", 1, 2),
  r("front", 1, 2),
  r("front", 1, 2, 4),
  r("front", 1),
  r("back", 3, 4),
  r("back", 3, 4),
  r("back", 1, 4),
  r("back", 3),
  r("back"), // no mapped skills: ignored
];

const counts = () => {
  const c = emptyCounts();
  sample.forEach((x) => addRespondent(c, x));
  return c;
};

describe("addRespondent", () => {
  it("ignores respondents without mapped skills", () => {
    const c = counts();
    expect(c.total).toBe(8);
    expect(c.devTypeTotal.get("back")).toBe(4);
  });

  it("counts skills and pairs", () => {
    const c = counts();
    expect(c.skill.get(1)).toBe(5);
    expect(c.pair.get(pairKey(2, 1))).toBe(3);
  });
});

describe("roleProfile", () => {
  const t = { minSupport: 0.5, minLift: 1.1, strongSupport: 0.9 };

  it("keeps frequent, role-specific skills with support and lift", () => {
    const p = roleProfile(counts(), { id: "fe", name: "Front-end", devTypes: ["front"] }, t);
    expect(p.respondents).toBe(4);
    // JS: support 1.0 (strong), React: support 0.75, lift 0.75 / (3/8) = 2
    expect(p.skills).toEqual([
      { skillId: 1, support: 1, lift: 1.6 },
      { skillId: 2, support: 0.75, lift: 2 },
    ]);
  });

  it("drops skills that are common but not specific to the role", () => {
    // SQL among back-end: support 0.75, lift 0.75 / (4/8) = 1.5 -> kept; JS: 0.25 -> dropped
    const p = roleProfile(counts(), { id: "be", name: "Back-end", devTypes: ["back"] }, t);
    expect(p.skills.map((s) => s.skillId)).toEqual([3, 4]);
  });

  it("specificOnly roles skip the strong-support shortcut", () => {
    // JS among front-end: support 1.0 but lift 1.6 -> still specific; with minLift 1.7 only React (lift 2) stays
    const strict = { ...t, minLift: 1.7 };
    const role = { id: "fe", name: "Front-end", devTypes: ["front"] };
    expect(roleProfile(counts(), role, strict).skills.map((s) => s.skillId)).toEqual([1, 2]);
    expect(roleProfile(counts(), { ...role, specificOnly: true }, strict).skills.map((s) => s.skillId)).toEqual([2]);
  });

  it("merges several devTypes into one role", () => {
    const p = roleProfile(counts(), { id: "all", name: "All", devTypes: ["front", "back"] }, t);
    expect(p.respondents).toBe(8);
  });
});

describe("relatedEdges", () => {
  it("scores pairs by Jaccard and keeps the strongest", () => {
    const edges = relatedEdges(counts(), { minJaccard: 0.4, topPerNode: 1 });
    // JS-React: 3 / (5 + 3 - 3) = 0.6; Python-SQL: 2 / (3 + 4 - 2) = 0.4
    // lift JS-React: 3*8 / (5*3) = 1.6; Python-SQL: 2*8 / (3*4) = 1.333
    expect(edges).toEqual([
      { from: 1, to: 2, jaccard: 0.6, lift: 1.6 },
      { from: 3, to: 4, jaccard: 0.4, lift: 1.333 },
    ]);
  });

  it("skips excluded pairs", () => {
    const edges = relatedEdges(counts(), { minJaccard: 0.4, topPerNode: 1, exclude: new Set([pairKey(1, 2)]) });
    expect(edges.map((e) => [e.from, e.to])).toEqual([[3, 4]]);
  });

  it("filters pairs by lift", () => {
    const edges = relatedEdges(counts(), { minJaccard: 0.4, topPerNode: 1, minLift: 1.5 });
    expect(edges.map((e) => [e.from, e.to])).toEqual([[1, 2]]);
  });
});
