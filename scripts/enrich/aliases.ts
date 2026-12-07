/**
 * Stage 1: category, aliases and exact survey terms for every base node.
 * LLM drafts -> data/curation/nodes.draft.json, reviewed into nodes.json.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { loadBaseSkills } from "../../src/graph/load.ts";
import { CATEGORIES, CategorySchema, type CuratedNode } from "../../src/graph/schema.ts";
import { completeJson } from "../lib/llm.ts";

const dir = new URL("../../data/curation/", import.meta.url);
const VOCAB_PATH = fileURLToPath(new URL("so-vocab.json", dir));
const OUT = fileURLToPath(new URL("nodes.draft.json", dir));
const BATCH_SIZE = 25;
const SOURCE = "llm:deepseek";

const VocabSchema = z.object({ columns: z.record(z.string(), z.record(z.string(), z.number())) });

const ResponseSchema = z.object({
  nodes: z.array(
    z.object({
      id: z.number().int(),
      category: CategorySchema,
      aliases: z.array(z.string()),
      surveyTerms: z.array(z.string()),
    }),
  ),
});

const SYSTEM = `You are a precise software-skills taxonomist. You answer with a single JSON object and nothing else.`;

function buildPrompt(batch: string[], vocabulary: string): string {
  return `For each skill below return its category, aliases and survey terms.

Rules:
- category: one of ${CATEGORIES.join(", ")}.
  language = programming/markup/query language; framework/library = code you import; database = DBMS or DB family;
  cloud = cloud provider or cloud service; devops-tool = CI/CD, containers, infra-as-code, monitoring;
  tool = other software tools (IDEs, trackers, design tools, AI assistants); practice = methodology or engineering approach;
  domain = broad field or umbrella area (e.g. "AI", "Mobile", "Data Analytics").
- aliases: other common names and spellings of exactly this skill (no broader or narrower skills). May be empty.
- surveyTerms: exact strings copied from the SURVEY VOCABULARY whose users certainly use this skill hands-on.
  A term may belong to several skills (e.g. "HTML/CSS" -> HTML and CSS). Do not map a term only because it is related.
  Umbrella skills may list the terms of their concrete members only if those members ARE this skill (e.g. not "PostgreSQL" for "SQL").
  Empty if nothing fits.

Return: {"nodes":[{"id":number,"category":string,"aliases":string[],"surveyTerms":string[]}]} with exactly one entry per skill.

SKILLS (id: name [parent]):
${batch.join("\n")}

SURVEY VOCABULARY (column: terms separated by " | "):
${vocabulary}`;
}

const skills = await loadBaseSkills();
const byId = new Map(skills.map((s) => [s.id, s]));
const vocab = VocabSchema.parse(JSON.parse(await readFile(VOCAB_PATH, "utf8")));
const knownTerms = new Set(Object.values(vocab.columns).flatMap((m) => Object.keys(m)));
const vocabulary = Object.entries(vocab.columns)
  .map(([col, m]) => `${col.replace(/HaveWorkedWith$/, "")}: ${Object.keys(m).join(" | ")}`)
  .join("\n");

const drafts: CuratedNode[] = [];
const sorted = [...skills].sort((a, b) => a.id - b.id);
for (let i = 0; i < sorted.length; i += BATCH_SIZE) {
  const batch = sorted.slice(i, i + BATCH_SIZE);
  const lines = batch.map((s) => {
    const parent = s.parent_id === null ? "" : ` [${byId.get(s.parent_id)?.name}]`;
    return `${s.id}: ${s.name}${parent}`;
  });
  const { data, cached } = await completeJson({
    system: SYSTEM,
    user: buildPrompt(lines, vocabulary),
    schema: ResponseSchema,
    maxTokens: 8192,
  });
  console.log(`batch ${i / BATCH_SIZE + 1}: ${data.nodes.length} nodes${cached ? " (cached)" : ""}`);

  const answered = new Map(data.nodes.map((n) => [n.id, n]));
  for (const skill of batch) {
    const n = answered.get(skill.id);
    if (!n) throw new Error(`LLM skipped skill ${skill.id} (${skill.name}); rerun or fix manually`);
    const unknown = n.surveyTerms.filter((t) => !knownTerms.has(t));
    if (unknown.length) console.warn(`  ${skill.name}: dropped unknown survey terms ${JSON.stringify(unknown)}`);
    drafts.push({
      id: skill.id,
      name: skill.name,
      category: n.category,
      aliases: [...new Set(n.aliases.map((a) => a.trim()).filter((a) => a && a !== skill.name))],
      surveyTerms: n.surveyTerms.filter((t) => knownTerms.has(t)),
      source: SOURCE,
    });
  }
}

const mapped = new Set(drafts.flatMap((d) => d.surveyTerms));
console.log(`\nnodes with survey terms: ${drafts.filter((d) => d.surveyTerms.length).length}/${drafts.length}`);
console.log(`survey terms used: ${mapped.size}/${knownTerms.size}`);
await writeFile(OUT, `${JSON.stringify(drafts, null, 2)}\n`);
console.log(`-> ${OUT}`);
