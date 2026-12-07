/**
 * Stage 2: role profiles and `related` edges from the SO Developer Survey.
 * Output (ODbL, committed): data/curation/roles.survey.json, related.survey.json
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadBaseSkills } from "../../src/graph/load.ts";
import { CuratedNodesSchema } from "../../src/graph/schema.ts";
import {
  addRespondent,
  emptyCounts,
  pairKey,
  relatedEdges,
  roleProfile,
  type ProfileThresholds,
  type RelatedOptions,
  type RoleDef,
} from "../../src/graph/survey-stats.ts";
import { SURVEY_SOURCE, ensureSurveyDownloaded, readSurvey } from "../lib/survey-csv.ts";

const dir = new URL("../../data/curation/", import.meta.url);
const path = (f: string) => fileURLToPath(new URL(f, dir));

export const SURVEY_ROLES: readonly RoleDef[] = [
  { id: "fullstack-developer", name: "Full-stack developer", devTypes: ["Developer, full-stack"] },
  { id: "backend-developer", name: "Back-end developer", devTypes: ["Developer, back-end"] },
  { id: "frontend-developer", name: "Front-end developer", devTypes: ["Developer, front-end"] },
  { id: "mobile-developer", name: "Mobile developer", devTypes: ["Developer, mobile"] },
  { id: "devops-engineer", name: "DevOps engineer", devTypes: ["DevOps engineer or professional"] },
  { id: "cloud-engineer", name: "Cloud infrastructure engineer", devTypes: ["Cloud infrastructure engineer"] },
  { id: "data-engineer", name: "Data engineer", devTypes: ["Data engineer"] },
  { id: "data-scientist", name: "Data scientist", devTypes: ["Data scientist"] },
  { id: "ai-ml-engineer", name: "AI/ML engineer", devTypes: ["AI/ML engineer", "Developer, AI apps or physical AI"] },
  { id: "qa-engineer", name: "QA / test engineer", devTypes: ["Developer, QA or test"] },
  { id: "software-architect", name: "Software architect", devTypes: ["Architect, software or solutions"] },
  { id: "engineering-manager", name: "Engineering manager", devTypes: ["Engineering manager"], specificOnly: true },
  { id: "project-manager", name: "Project manager", devTypes: ["Project manager"], specificOnly: true },
  { id: "product-manager", name: "Product manager", devTypes: ["Product manager"], specificOnly: true },
  // managers and analysts who answer a developer survey are biased towards coders: specificOnly
  // the survey has one combined "data or business analyst" type; it cross-checks both analyst roles
  { id: "business-analyst", name: "Business analyst", devTypes: ["Data or business analyst"], specificOnly: true },
  { id: "bi-analyst", name: "BI analyst", devTypes: ["Data or business analyst"], specificOnly: true },
];

const THRESHOLDS: ProfileThresholds = { minSupport: 0.2, minLift: 1.1, strongSupport: 0.5 };
const RELATED: Omit<RelatedOptions, "exclude"> = { minJaccard: 0.1, minLift: 1.3, topPerNode: 5 };

await ensureSurveyDownloaded();
const base = await loadBaseSkills();
const nodes = CuratedNodesSchema.parse(JSON.parse(await readFile(path("nodes.json"), "utf8")));
const name = new Map(nodes.map((n) => [n.id, n.name]));

// survey term -> node ids
const termToIds = new Map<string, number[]>();
for (const n of nodes) for (const t of n.surveyTerms) termToIds.set(t, [...(termToIds.get(t) ?? []), n.id]);

// pairs linked by construction (shared survey term) or already linked in the taxonomy
const exclude = new Set<number>();
for (const ids of termToIds.values()) for (const a of ids) for (const b of ids) if (a < b) exclude.add(pairKey(a, b));
for (const s of base) if (s.parent_id !== null) exclude.add(pairKey(s.id, s.parent_id));

const counts = emptyCounts();
for await (const row of readSurvey()) {
  const skills = new Set<number>();
  for (const values of row.tech.values()) for (const v of values) termToIds.get(v)?.forEach((id) => skills.add(id));
  addRespondent(counts, { devTypes: row.devTypes, skills });
}

const profiles = SURVEY_ROLES.map((r) => roleProfile(counts, r, THRESHOLDS));
const related = relatedEdges(counts, { ...RELATED, exclude });

await writeFile(
  path("roles.survey.json"),
  `${JSON.stringify(
    {
      source: SURVEY_SOURCE,
      respondentsWithSkills: counts.total,
      thresholds: THRESHOLDS,
      roles: profiles.map((p) => ({
        id: p.role.id,
        name: p.role.name,
        devTypes: p.role.devTypes,
        respondents: p.respondents,
        skills: p.skills.map((s) => ({ ...s, name: name.get(s.skillId) })),
      })),
    },
    null,
    2,
  )}\n`,
);
await writeFile(
  path("related.survey.json"),
  `${JSON.stringify(
    {
      source: SURVEY_SOURCE,
      method: { metric: "jaccard", ...RELATED, excluded: "pairs sharing a survey term or a taxonomy link" },
      edges: related.map((e) => ({ ...e, names: [name.get(e.from), name.get(e.to)] })),
    },
    null,
    2,
  )}\n`,
);

console.log(`respondents with mapped skills: ${counts.total}`);
for (const p of profiles) {
  const top = p.skills.map((s) => `${name.get(s.skillId)} ${s.support}/${s.lift}`).join(", ");
  console.log(`\n${p.role.name} (n=${p.respondents}, ${p.skills.length} skills): ${top}`);
}
console.log(`\nrelated edges: ${related.length}`);
for (const e of related.slice(0, 15)) console.log(`  ${name.get(e.from)} — ${name.get(e.to)}: ${e.jaccard}`);
