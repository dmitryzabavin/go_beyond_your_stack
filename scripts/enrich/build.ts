/**
 * Final step: merge the starter graph and all curated layers into
 * data/graph.enriched.json, validated by EnrichedGraphSchema.
 * No network and no LLM calls: runs from committed files only.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { topoSort } from "../../src/graph/dag.ts";
import { ENRICHED_GRAPH_PATH, loadBaseSkills } from "../../src/graph/load.ts";
import {
  CuratedNodesSchema,
  EnrichedGraphSchema,
  NewNodesSchema,
  NodeContentSchema,
  RoleSchema,
  type Edge,
  type EnrichedGraph,
  type EnrichedNode,
  type Source,
} from "../../src/graph/schema.ts";

const dir = new URL("../../data/curation/", import.meta.url);
const readJson = async (f: string): Promise<unknown> =>
  JSON.parse(await readFile(fileURLToPath(new URL(f, dir)), "utf8"));

const SOURCES: Source[] = [
  {
    id: "starter",
    name: "Proxify hackathon starter skill graph (skills.json)",
    license: "provided by the challenge organisers",
    provides: "100 skills and their parent (taxonomy) links",
  },
  {
    id: "so-survey-2025",
    name: "Stack Overflow Developer Survey 2025",
    url: "https://survey.stackoverflow.co/",
    license: "ODbL 1.0 (contents: DbCL 1.0)",
    provides: "developer role profiles, related-skill edges",
  },
  {
    id: "onet-31.0",
    name: "O*NET 31.0 Database (Software Skills), U.S. Department of Labor/ETA",
    url: "https://www.onetcenter.org/database.html",
    license: "CC BY 4.0",
    provides: "in-demand technologies of analyst and manager occupations",
  },
  {
    id: "llm:deepseek",
    name: "DeepSeek (deepseek-chat), validated and human-reviewed drafts",
    url: "https://api-docs.deepseek.com/",
    license: "generated content",
    provides: "categories, aliases, prerequisite (requires) edges, learning content (links verified over HTTP)",
  },
  {
    id: "curated",
    name: "Manual curation by the project author",
    license: "same as this repository",
    provides: "new analyst/product nodes, core role skills, review fixes",
  },
];

const RequiresSchema = z.array(
  z.object({ from: z.number(), to: z.number(), confidence: z.number(), source: z.string() }),
);
const RelatedSchema = z.object({
  source: z.object({ id: z.string() }),
  edges: z.array(z.object({ from: z.number(), to: z.number(), jaccard: z.number() })),
});

const base = await loadBaseSkills();
const curated = CuratedNodesSchema.parse(await readJson("nodes.json"));
const fresh = NewNodesSchema.parse(await readJson("nodes.new.json"));
const requires = RequiresSchema.parse(await readJson("requires.json"));
const related = RelatedSchema.parse(await readJson("related.survey.json"));
const roleAliases = z.record(z.string(), z.array(z.string().min(1))).parse(await readJson("roles.aliases.json"));
const roles = z
  .array(RoleSchema)
  .parse(await readJson("roles.json"))
  .map((r) => ({ ...r, aliases: roleAliases[r.id] ?? [] }));
for (const id of Object.keys(roleAliases)) {
  if (!roles.some((r) => r.id === id)) throw new Error(`roles.aliases.json: unknown role ${id}`);
}

const content = z.record(z.string(), NodeContentSchema).parse(await readJson("content.json"));

const curatedById = new Map(curated.map((c) => [c.id, c]));
const nodes: EnrichedNode[] = [
  ...base.map((b) => {
    const c = curatedById.get(b.id);
    if (!c) throw new Error(`nodes.json misses ${b.id} ${b.name}`);
    const aliases = [...new Set([...c.aliases, ...c.surveyTerms])].filter((a) => a !== b.name);
    return { id: b.id, name: b.name, category: c.category, aliases, origin: "base" as const };
  }),
  ...fresh.map((n) => ({ id: n.id, name: n.name, category: n.category, aliases: n.aliases, origin: "curated" as const })),
]
  .map((n) => {
    const c = content[n.id];
    return c ? { ...n, content: c } : n;
  })
  .sort((a, b) => a.id - b.id);

const edges: Edge[] = [
  ...base
    .filter((b) => b.parent_id !== null)
    .map((b) => ({ from: b.id, to: b.parent_id!, type: "taxonomy" as const, source: "starter" })),
  ...fresh
    .filter((n) => n.parent_id !== null)
    .map((n) => ({ from: n.id, to: n.parent_id!, type: "taxonomy" as const, source: "curated" })),
  ...requires.map((e) => ({ from: e.from, to: e.to, type: "requires" as const, confidence: e.confidence, source: e.source })),
  ...related.edges.map((e) => ({
    from: e.from,
    to: e.to,
    type: "related" as const,
    weight: e.jaccard,
    source: related.source.id,
  })),
];

const sort = topoSort(
  nodes.map((n) => n.id),
  edges.filter((e) => e.type === "requires"),
);
if (!sort.ok) throw new Error(`requires edges have a cycle among ${sort.cycleNodes.join(", ")}`);

const graph: EnrichedGraph = EnrichedGraphSchema.parse({
  version: 1,
  generatedAt: new Date().toISOString(),
  sources: SOURCES,
  nodes,
  edges,
  roles,
});
await writeFile(ENRICHED_GRAPH_PATH, `${JSON.stringify(graph, null, 2)}\n`);

const count = (t: Edge["type"]) => edges.filter((e) => e.type === t).length;
console.log(
  `nodes ${nodes.length} (new ${fresh.length}, with content ${nodes.filter((n) => "content" in n).length}); edges: taxonomy ${count("taxonomy")}, requires ${count("requires")}, ` +
    `related ${count("related")}; roles ${roles.length} -> ${ENRICHED_GRAPH_PATH}`,
);
