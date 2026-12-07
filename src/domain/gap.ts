/**
 * Gap analysis: which skills the goal needs, at which grade, and which of
 * them the profile is missing. Prerequisites are pulled in through
 * `requires` edges until a skill the user already knows is reached.
 */
import { gradeAt, gradeRank, isBelow, maxGrade, type Grade } from "./grades.ts";
import type { GapReason, Goal, Profile } from "./profile.ts";
import type { SkillGraph } from "./skill-graph.ts";

/** Role skills below this weight are not part of the goal by default. */
export const MIN_ROLE_WEIGHT = 0.3;

export interface GapItem {
  skillId: number;
  currentGrade: Grade;
  requiredGrade: Grade;
  /** strongest goal weight, 0 for pure prerequisites */
  weight: number;
  reasons: GapReason[];
}

export interface GapAnalysis {
  /** skills below the required grade */
  gaps: GapItem[];
  /** skills the goal needs that the profile already has at the required grade */
  satisfied: GapItem[];
}

/**
 * Required grade from how central a skill is to the goal:
 * defining skills (≥ 0.8) at the target grade, expected ones (≥ 0.5) one grade
 * lower, supporting ones at junior. Never below junior.
 */
export function requiredGrade(weight: number, target: Grade): Grade {
  const rank = weight >= 0.8 ? gradeRank(target) : weight >= 0.5 ? gradeRank(target) - 1 : 1;
  return gradeAt(Math.max(1, rank));
}

/** Skills the goal itself names, with weight and sources. */
export function goalTargets(graph: SkillGraph, goal: Goal): Map<number, { weight: number; sources: string[] }> {
  if (goal.kind === "role") {
    const role = graph.role(goal.roleId);
    if (!role) throw new RangeError(`unknown role ${goal.roleId}`);
    return new Map(
      role.skills.filter((s) => s.weight >= MIN_ROLE_WEIGHT).map((s) => [s.skillId, { weight: s.weight, sources: s.sources }]),
    );
  }
  return new Map(goal.skillIds.filter((id) => graph.has(id)).map((id) => [id, { weight: 1, sources: ["goal"] }]));
}

export function analyzeGaps(graph: SkillGraph, profile: Profile): GapAnalysis {
  const current = new Map(profile.skills.map((s) => [s.skillId, s.grade]));
  const gradeOf = (id: number): Grade => current.get(id) ?? "none";
  const removed = new Set(profile.gapOverrides.remove);
  const target: Grade = profile.goal?.targetGrade ?? "middle";
  const needed = new Map<number, GapItem>();

  const need = (skillId: number, grade: Grade, weight: number, reason: GapReason) => {
    if (removed.has(skillId) || !graph.has(skillId)) return;
    const item = needed.get(skillId);
    if (item) {
      item.requiredGrade = maxGrade(item.requiredGrade, grade);
      item.weight = Math.max(item.weight, weight);
      item.reasons.push(reason);
    } else {
      needed.set(skillId, { skillId, currentGrade: gradeOf(skillId), requiredGrade: grade, weight, reasons: [reason] });
    }
  };

  if (profile.goal) {
    for (const [id, { weight, sources }] of goalTargets(graph, profile.goal)) {
      need(id, requiredGrade(weight, target), weight, { kind: "goal", weight, sources });
    }
  }
  for (const id of profile.gapOverrides.add) need(id, requiredGrade(0.6, target), 0.6, { kind: "manual" });

  // Pull in missing prerequisites of every real gap; stop at skills the user knows.
  const queue = [...needed.values()].filter((i) => isBelow(i.currentGrade, i.requiredGrade)).map((i) => i.skillId);
  const expanded = new Set<number>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (expanded.has(id)) continue;
    expanded.add(id);
    for (const pre of graph.directPrerequisites(id)) {
      // known prerequisites are recorded (as satisfied) but not expanded further
      need(pre, "junior", 0, { kind: "prerequisite", of: id });
      if (gradeOf(pre) === "none" && !removed.has(pre)) queue.push(pre);
    }
  }

  const byWeight = (a: GapItem, b: GapItem) => b.weight - a.weight || a.skillId - b.skillId;
  const all = [...needed.values()];
  return {
    gaps: all.filter((i) => isBelow(i.currentGrade, i.requiredGrade)).sort(byWeight),
    satisfied: all.filter((i) => !isBelow(i.currentGrade, i.requiredGrade)).sort(byWeight),
  };
}
