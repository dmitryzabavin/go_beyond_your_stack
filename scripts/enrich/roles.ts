/**
 * Stage 2b: merge role evidence from the SO survey, O*NET and curated core
 * skills into one profile per role. Output: data/curation/roles.json
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { loadBaseSkills } from "../../src/graph/load.ts";
import { mergeRoleSkills, type RoleSkillEvidence } from "../../src/graph/roles.ts";
import { NewNodesSchema, RoleSchema } from "../../src/graph/schema.ts";
import { ONET_IN_DEMAND_WEIGHT, ROLES, SURVEY_CROSS_CHECK_FACTOR } from "../lib/roles-config.ts";

const dir = new URL("../../data/curation/", import.meta.url);
const path = (f: string) => fileURLToPath(new URL(f, dir));
const readJson = async (f: string): Promise<unknown> => JSON.parse(await readFile(path(f), "utf8"));

const SurveyRolesSchema = z.object({
  source: z.object({ id: z.string() }),
  roles: z.array(z.object({ id: z.string(), skills: z.array(z.object({ skillId: z.number(), support: z.number() })) })),
});
const OnetRolesSchema = z.object({
  source: z.object({ id: z.string() }),
  roles: z.array(z.object({ id: z.string(), skillIds: z.array(z.number()) })),
});
const CoreSchema = z.object({ roles: z.record(z.string(), z.record(z.string(), z.number().min(0).max(1))) });
const CORE_SOURCE = "curated";

const base = await loadBaseSkills();
const newNodes = NewNodesSchema.parse(await readJson("nodes.new.json"));
const allNodes = [...base.map((b) => ({ id: b.id, name: b.name })), ...newNodes];
const idByName = new Map(allNodes.map((n) => [n.name, n.id]));
const nameById = new Map(allNodes.map((n) => [n.id, n.name]));

// new nodes: unique ids and names, parents exist
for (const n of newNodes) {
  if (base.some((b) => b.id === n.id || b.name === n.name)) throw new Error(`new node ${n.name} clashes with the starter graph`);
  if (n.parent_id !== null && !nameById.has(n.parent_id)) throw new Error(`new node ${n.name}: unknown parent ${n.parent_id}`);
}

const survey = SurveyRolesSchema.parse(await readJson("roles.survey.json"));
const onet = OnetRolesSchema.parse(await readJson("roles.onet.json"));
const core = CoreSchema.parse(await readJson("roles.core.json"));

const unknownCoreRoles = Object.keys(core.roles).filter((id) => !ROLES.some((r) => r.id === id));
if (unknownCoreRoles.length) throw new Error(`roles.core.json: unknown roles ${unknownCoreRoles.join(", ")}`);

const roles = ROLES.map((cfg) => {
  const evidence: RoleSkillEvidence[] = [];
  const factor = cfg.surveyCrossCheckOnly ? SURVEY_CROSS_CHECK_FACTOR : 1;
  for (const s of survey.roles.find((r) => r.id === cfg.id)?.skills ?? []) {
    evidence.push({ skillId: s.skillId, weight: s.support * factor, source: survey.source.id });
  }
  for (const id of onet.roles.find((r) => r.id === cfg.id)?.skillIds ?? []) {
    evidence.push({ skillId: id, weight: ONET_IN_DEMAND_WEIGHT, source: onet.source.id });
  }
  for (const [name, weight] of Object.entries(core.roles[cfg.id] ?? {})) {
    const id = idByName.get(name);
    if (id === undefined) throw new Error(`roles.core.json: ${cfg.id} has unknown skill "${name}"`);
    evidence.push({ skillId: id, weight, source: CORE_SOURCE });
  }
  const skills = mergeRoleSkills(evidence);
  return RoleSchema.parse({
    id: cfg.id,
    name: cfg.name,
    sources: [...new Set(skills.flatMap((s) => s.sources))].sort(),
    skills,
  });
});

const readable = roles.map((r) => ({ ...r, skills: r.skills.map((s) => ({ ...s, name: nameById.get(s.skillId) })) }));
await writeFile(path("roles.json"), `${JSON.stringify(readable, null, 2)}\n`);

for (const r of roles) {
  const top = r.skills
    .slice(0, 12)
    .map((s) => `${nameById.get(s.skillId)} ${s.weight}${s.sources.length > 1 ? "*" : ""}`)
    .join(", ");
  console.log(`${r.name} [${r.sources.join(", ")}] ${r.skills.length}: ${top}`);
}
console.log("\n* = confirmed by more than one source");
