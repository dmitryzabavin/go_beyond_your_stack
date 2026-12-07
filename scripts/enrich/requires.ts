/**
 * Stage 3: `requires` (prerequisite) edges.
 * LLM proposes direct prerequisites -> confidence filter -> manual overrides
 * -> cycle breaking -> transitive reduction.
 * Output: data/curation/requires.json, docs/reports/requires-review.md
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { breakCycles, transitiveReduction } from "../../src/graph/dag.ts";
import { loadBaseSkills } from "../../src/graph/load.ts";
import { CuratedNodesSchema, NewNodesSchema } from "../../src/graph/schema.ts";
import { completeJson } from "../lib/llm.ts";

const root = new URL("../../", import.meta.url);
const path = (f: string) => fileURLToPath(new URL(f, root));
const readJson = async (f: string): Promise<unknown> => JSON.parse(await readFile(path(f), "utf8"));

const BATCH_SIZE = 15;
const MIN_CONFIDENCE = 0.6;
const LLM_SOURCE = "llm:deepseek";
const MANUAL_SOURCE = "curated";

const ResponseSchema = z.object({
  skills: z.array(
    z.object({
      id: z.number().int(),
      prerequisites: z.array(
        z.object({ id: z.number().int(), confidence: z.number().min(0).max(1), rationale: z.string() }),
      ),
    }),
  ),
});

/** Overrides use skill names so the review file reads without an id table. */
const OverridesSchema = z.object({
  add: z.array(z.object({ from: z.string(), to: z.string(), rationale: z.string() })),
  remove: z.array(z.object({ from: z.string(), to: z.string(), reason: z.string() })),
});

export interface RequiresEdge {
  from: number;
  to: number;
  confidence: number;
  rationale: string;
  source: string;
}

const SYSTEM = "You are a senior engineer and curriculum designer. You answer with a single JSON object and nothing else.";

function buildPrompt(catalog: string, batch: string): string {
  return `We build learning paths over the skill catalog below. For each TARGET skill, list its DIRECT prerequisites:
skills from the catalog a learner must already know before they can meaningfully start learning the target.

Rules:
- Only ids from the CATALOG. Never the target itself.
- Direct prerequisites only: if A needs B and B needs C, list B for A, not C.
- "Used together" or "related" is NOT a prerequisite (Docker does not require Kubernetes; React does not require Redux).
- Belonging to a family is not enough (Kotlin does not require Android; Jest is a JavaScript tool, so Jest requires JavaScript).
- Foundational skills (e.g. Git, HTML, SQL, Python, Linux, Agile) usually have none. Empty list is fine.
- At most 3 prerequisites per target. confidence: 0..1 that a typical curriculum teaches the prerequisite first.
- rationale: max 12 words.

Return {"skills":[{"id":number,"prerequisites":[{"id":number,"confidence":number,"rationale":string}]}]} with one entry per target.

CATALOG (id: name [category]):
${catalog}

TARGETS:
${batch}`;
}

const base = await loadBaseSkills();
const curated = CuratedNodesSchema.parse(await readJson("data/curation/nodes.json"));
const fresh = NewNodesSchema.parse(await readJson("data/curation/nodes.new.json"));
const nodes = [
  ...curated.map((n) => ({ id: n.id, name: n.name, category: n.category })),
  ...fresh.map((n) => ({ id: n.id, name: n.name, category: n.category })),
].sort((a, b) => a.id - b.id);
const name = new Map(nodes.map((n) => [n.id, n.name]));
if (nodes.length !== base.length + fresh.length) throw new Error("nodes.json does not cover the starter graph");

const catalog = nodes.map((n) => `${n.id}: ${n.name} [${n.category}]`).join("\n");
const batches: (typeof nodes)[] = [];
for (let i = 0; i < nodes.length; i += BATCH_SIZE) batches.push(nodes.slice(i, i + BATCH_SIZE));

const responses = await Promise.all(
  batches.map((batch) =>
    completeJson({
      system: SYSTEM,
      user: buildPrompt(catalog, batch.map((n) => `${n.id}: ${n.name}`).join("\n")),
      schema: ResponseSchema,
      maxTokens: 8192,
    }),
  ),
);
console.log(`LLM batches: ${responses.length} (${responses.filter((r) => r.cached).length} cached)`);

// 1. collect and validate proposals
const proposed: RequiresEdge[] = [];
const invalid: string[] = [];
responses.forEach(({ data }, i) => {
  const expected = new Set(batches[i]!.map((n) => n.id));
  for (const s of data.skills) {
    if (!expected.has(s.id)) {
      invalid.push(`unexpected target ${s.id}`);
      continue;
    }
    for (const p of s.prerequisites) {
      if (!name.has(p.id) || p.id === s.id) invalid.push(`${name.get(s.id)} -> unknown/self ${p.id}`);
      else proposed.push({ from: s.id, to: p.id, confidence: p.confidence, rationale: p.rationale, source: LLM_SOURCE });
    }
  }
});

// 2. confidence filter
const lowConfidence = proposed.filter((e) => e.confidence < MIN_CONFIDENCE);
let edges = proposed.filter((e) => e.confidence >= MIN_CONFIDENCE);

// 3. manual overrides
const overrides = OverridesSchema.parse(await readJson("data/curation/requires.overrides.json"));
const idByName = new Map(nodes.map((n) => [n.name, n.id]));
const resolve = (o: { from: string; to: string }) => {
  const from = idByName.get(o.from);
  const to = idByName.get(o.to);
  if (from === undefined || to === undefined) throw new Error(`override: unknown skill in ${o.from} -> ${o.to}`);
  return { from, to };
};
const key = (e: { from: number; to: number }) => `${e.from}>${e.to}`;
const removeKeys = new Set(overrides.remove.map((r) => key(resolve(r))));
const removedManually = edges.filter((e) => removeKeys.has(key(e)));
const staleRemovals = overrides.remove.filter((r) => !proposed.some((e) => key(e) === key(resolve(r))));
if (staleRemovals.length) {
  console.warn(`overrides remove edges the LLM no longer proposes: ${staleRemovals.map((r) => `${r.from} -> ${r.to}`).join("; ")}`);
}
edges = edges.filter((e) => !removeKeys.has(key(e)));
for (const a of overrides.add) {
  const { from, to } = resolve(a);
  edges = edges.filter((e) => key(e) !== key({ from, to }));
  edges.push({ from, to, confidence: 1, rationale: a.rationale, source: MANUAL_SOURCE });
}

// 4. cycles: drop the weakest edge of each cycle
const { kept: acyclic, dropped: cycleDropped } = breakCycles(edges, (e) => e.confidence);

// 5. transitive reduction
const { kept: final, redundant } = transitiveReduction(acyclic);
final.sort((a, b) => a.from - b.from || a.to - b.to);

await writeFile(
  path("data/curation/requires.json"),
  `${JSON.stringify(
    final.map((e) => ({ ...e, names: [name.get(e.from), name.get(e.to)] })),
    null,
    2,
  )}\n`,
);

// review report
const fmt = (e: RequiresEdge) =>
  `| ${name.get(e.from)} | ${name.get(e.to)} | ${e.confidence} | ${e.source} | ${e.rationale.replaceAll("|", "/")} |`;
const table = (title: string, list: RequiresEdge[]) =>
  list.length
    ? `## ${title} (${list.length})\n\n| Skill | Requires | Conf. | Source | Rationale |\n|---|---|---|---|---|\n${list.map(fmt).join("\n")}\n`
    : `## ${title} (0)\n`;
const report = `# \`requires\` edges: review report

Generated by \`npm run enrich:requires\`. Edit \`data/curation/requires.overrides.json\` to add or remove edges, then rerun.

- proposed by LLM: ${proposed.length}; invalid ids: ${invalid.length}
- below confidence ${MIN_CONFIDENCE}: ${lowConfidence.length}
- removed / added manually: ${removedManually.length} / ${overrides.add.length}
- dropped to break cycles: ${cycleDropped.length}
- redundant (implied by a longer path): ${redundant.length}
- **final: ${final.length} edges over ${new Set(final.flatMap((e) => [e.from, e.to])).size} nodes**

${table("Final edges", final)}
${table("Dropped to break cycles", cycleDropped)}
${table("Redundant (transitive)", redundant)}
${table("Below confidence threshold", lowConfidence)}
${table("Removed manually", removedManually)}
${invalid.length ? `## Invalid proposals\n\n${invalid.map((i) => `- ${i}`).join("\n")}\n` : ""}`;
await mkdir(path("docs/reports"), { recursive: true });
await writeFile(path("docs/reports/requires-review.md"), report);

console.log(
  `proposed ${proposed.length}, low-confidence ${lowConfidence.length}, invalid ${invalid.length}, ` +
    `cycle-dropped ${cycleDropped.length}, redundant ${redundant.length}, final ${final.length}`,
);
