/**
 * Demo data: one fictional persona, a back-end developer with no goal yet
 * (the demo sets it from free text). Rerunnable: replaces a profile with the
 * same name in data/db.json.
 */
import { fileURLToPath } from "node:url";
import { ProfileService } from "../src/app/profile-service.ts";
import type { Grade } from "../src/domain/grades.ts";
import { SkillGraph } from "../src/domain/skill-graph.ts";
import { loadEnrichedGraph } from "../src/graph/load.ts";
import { JsonFileProfileRepository } from "../src/storage/profile-repository.ts";

const PERSONA = {
  name: "Alex Rivera",
  experienceYears: 6,
  skills: {
    Python: "senior",
    SQL: "middle",
    PostgreSQL: "middle",
    Docker: "middle",
    Git: "senior",
    "REST API": "middle",
    Linux: "middle",
  } satisfies Record<string, Grade>,
};

const enriched = await loadEnrichedGraph();
if (!enriched) throw new Error("data/graph.enriched.json is missing; run `npm run enrich:build`");
const graph = new SkillGraph(enriched);
const idByName = new Map(graph.nodes.map((n) => [n.name, n.id]));

const skills = Object.entries(PERSONA.skills).map(([name, grade]) => {
  const skillId = idByName.get(name);
  if (skillId === undefined) throw new Error(`seed: unknown skill "${name}"`);
  return { skillId, grade };
});

const repo = new JsonFileProfileRepository(fileURLToPath(new URL("../data/db.json", import.meta.url)));
const service = new ProfileService(graph, repo);
for (const p of await service.list()) if (p.name === PERSONA.name) await service.delete(p.id);
const { profile } = await service.create({ name: PERSONA.name, experienceYears: PERSONA.experienceYears, skills, goal: null });
console.log(`seeded "${profile.name}" (${profile.id}) with ${skills.length} skills -> data/db.json`);
