import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  BaseSkillsSchema,
  EnrichedGraphSchema,
  type BaseSkill,
  type EnrichedGraph,
} from "./schema.ts";

const dataDir = new URL("../../data/", import.meta.url);
export const BASE_GRAPH_PATH = fileURLToPath(new URL("skills.json", dataDir));
export const ENRICHED_GRAPH_PATH = fileURLToPath(new URL("graph.enriched.json", dataDir));

export class GraphIntegrityError extends Error {
  override name = "GraphIntegrityError";
}

/**
 * Validates base skills as a whole: unique ids and parents that exist
 * anywhere in the array (parents may appear after their children).
 */
export function parseBaseSkills(raw: unknown): BaseSkill[] {
  const skills = BaseSkillsSchema.parse(raw);
  const ids = new Set<number>();
  for (const s of skills) {
    if (ids.has(s.id)) throw new GraphIntegrityError(`duplicate skill id ${s.id}`);
    ids.add(s.id);
  }
  for (const s of skills) {
    if (s.parent_id !== null && !ids.has(s.parent_id)) {
      throw new GraphIntegrityError(`skill ${s.id} (${s.name}) has unknown parent ${s.parent_id}`);
    }
  }
  return skills;
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8")) as unknown;
}

export async function loadBaseSkills(path = BASE_GRAPH_PATH): Promise<BaseSkill[]> {
  return parseBaseSkills(await readJson(path));
}

/** Returns the overlay, or `null` when it has not been built yet. */
export async function loadEnrichedGraph(path = ENRICHED_GRAPH_PATH): Promise<EnrichedGraph | null> {
  try {
    return EnrichedGraphSchema.parse(await readJson(path));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}
