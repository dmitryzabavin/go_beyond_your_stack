/**
 * Pure statistics over survey respondents: per-role skill profiles
 * (support and lift) and skill co-usage (Jaccard).
 */

export interface Respondent {
  readonly devTypes: readonly string[];
  readonly skills: ReadonlySet<number>;
}

export interface SurveyCounts {
  /** respondents with at least one mapped skill */
  total: number;
  skill: Map<number, number>;
  /** key: pairKey(a, b) with a < b */
  pair: Map<number, number>;
  devTypeTotal: Map<string, number>;
  devTypeSkill: Map<string, Map<number, number>>;
}

const PAIR_BASE = 1_000_000;
export const pairKey = (a: number, b: number): number => (a < b ? a * PAIR_BASE + b : b * PAIR_BASE + a);
const unpair = (k: number): [number, number] => [Math.floor(k / PAIR_BASE), k % PAIR_BASE];

const inc = <K>(m: Map<K, number>, k: K, by = 1) => m.set(k, (m.get(k) ?? 0) + by);

export function emptyCounts(): SurveyCounts {
  return { total: 0, skill: new Map(), pair: new Map(), devTypeTotal: new Map(), devTypeSkill: new Map() };
}

/** Adds one respondent. Respondents without mapped skills are ignored. */
export function addRespondent(c: SurveyCounts, r: Respondent): void {
  if (r.skills.size === 0) return;
  c.total++;
  const skills = [...r.skills].sort((a, b) => a - b);
  skills.forEach((s, i) => {
    inc(c.skill, s);
    for (let j = i + 1; j < skills.length; j++) inc(c.pair, pairKey(s, skills[j]!));
  });
  for (const d of r.devTypes) {
    inc(c.devTypeTotal, d);
    let m = c.devTypeSkill.get(d);
    if (!m) c.devTypeSkill.set(d, (m = new Map()));
    for (const s of skills) inc(m, s);
  }
}

export interface RoleDef {
  readonly id: string;
  readonly name: string;
  readonly devTypes: readonly string[];
  /**
   * Keep only skills more common in this role than overall (no `strongSupport`
   * shortcut). For roles where survey respondents are biased towards coders,
   * e.g. managers and analysts.
   */
  readonly specificOnly?: boolean;
}

export interface ProfileThresholds {
  /** keep if support >= minSupport and lift >= minLift ... */
  readonly minSupport: number;
  readonly minLift: number;
  /** ... or if support >= strongSupport regardless of lift */
  readonly strongSupport: number;
}

export interface ProfileSkill {
  skillId: number;
  /** P(skill | role) */
  support: number;
  /** P(skill | role) / P(skill) */
  lift: number;
}

export interface RoleProfile {
  role: RoleDef;
  respondents: number;
  skills: ProfileSkill[];
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function roleProfile(c: SurveyCounts, role: RoleDef, t: ProfileThresholds): RoleProfile {
  const respondents = role.devTypes.reduce((n, d) => n + (c.devTypeTotal.get(d) ?? 0), 0);
  const counts = new Map<number, number>();
  for (const d of role.devTypes) for (const [s, n] of c.devTypeSkill.get(d) ?? []) inc(counts, s, n);

  const skills: ProfileSkill[] = [];
  if (respondents > 0 && c.total > 0) {
    for (const [skillId, n] of counts) {
      const support = n / respondents;
      const lift = support / ((c.skill.get(skillId) ?? 0) / c.total);
      const specific = support >= t.minSupport && lift >= t.minLift;
      if (specific || (!role.specificOnly && support >= t.strongSupport)) {
        skills.push({ skillId, support: round3(support), lift: round3(lift) });
      }
    }
  }
  skills.sort((a, b) => b.support - a.support || a.skillId - b.skillId);
  return { role, respondents, skills };
}

export interface RelatedOptions {
  readonly minJaccard: number;
  /** P(a,b) / (P(a) P(b)); filters out pairs that co-occur only because both are ubiquitous (e.g. Git) */
  readonly minLift?: number;
  readonly topPerNode: number;
  /** pairs to skip, e.g. linked by construction (shared survey term) or already in the taxonomy */
  readonly exclude?: ReadonlySet<number>;
}

export interface RelatedEdge {
  from: number;
  to: number;
  jaccard: number;
  lift: number;
}

/**
 * Undirected co-usage edges (from < to). An edge is kept when it is among
 * the top-N strongest edges of at least one of its two nodes.
 */
export function relatedEdges(c: SurveyCounts, o: RelatedOptions): RelatedEdge[] {
  const byNode = new Map<number, RelatedEdge[]>();
  for (const [key, nab] of c.pair) {
    if (o.exclude?.has(key)) continue;
    const [a, b] = unpair(key);
    const na = c.skill.get(a) ?? 0;
    const nb = c.skill.get(b) ?? 0;
    const jaccard = nab / (na + nb - nab);
    const lift = (nab * c.total) / (na * nb);
    if (jaccard < o.minJaccard || lift < (o.minLift ?? 0)) continue;
    const edge = { from: a, to: b, jaccard: round3(jaccard), lift: round3(lift) };
    for (const n of [a, b]) {
      const list = byNode.get(n);
      if (list) list.push(edge);
      else byNode.set(n, [edge]);
    }
  }
  const kept = new Map<number, RelatedEdge>();
  for (const list of byNode.values()) {
    list.sort((x, y) => y.jaccard - x.jaccard);
    for (const e of list.slice(0, o.topPerNode)) kept.set(pairKey(e.from, e.to), e);
  }
  return [...kept.values()].sort((x, y) => y.jaccard - x.jaccard || x.from - y.from || x.to - y.to);
}
