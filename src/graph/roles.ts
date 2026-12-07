import type { RoleSkill } from "./schema.ts";

/** One source's claim that a role needs a skill with some weight. */
export interface RoleSkillEvidence {
  readonly skillId: number;
  readonly weight: number;
  readonly source: string;
}

/**
 * Merges evidence from several sources into one profile: the weight is the
 * strongest claim, and every source that mentions the skill is kept.
 * Sorted by weight (desc), then skill id.
 */
export function mergeRoleSkills(evidence: Iterable<RoleSkillEvidence>): RoleSkill[] {
  const merged = new Map<number, { weight: number; sources: Set<string> }>();
  for (const e of evidence) {
    const cur = merged.get(e.skillId);
    if (cur) {
      cur.weight = Math.max(cur.weight, e.weight);
      cur.sources.add(e.source);
    } else {
      merged.set(e.skillId, { weight: e.weight, sources: new Set([e.source]) });
    }
  }
  return [...merged]
    .map(([skillId, { weight, sources }]) => ({
      skillId,
      weight: Math.round(Math.min(1, Math.max(0, weight)) * 1000) / 1000,
      sources: [...sources].sort(),
    }))
    .sort((a, b) => b.weight - a.weight || a.skillId - b.skillId);
}
