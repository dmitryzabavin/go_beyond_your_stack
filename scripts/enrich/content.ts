/**
 * Stage 4: learning content per node (summary, links, tasks per grade,
 * self-check questions, a short quiz).
 * LLM draft (cached) -> zod validation -> every link checked over HTTP ->
 * dead links dropped. Link check results are stored, so reruns are offline;
 * pass --check-links to check all links again.
 * Output: data/curation/content.json, data/curation/content.links.json,
 *         docs/reports/content-review.md
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { loadEnrichedGraph } from "../../src/graph/load.ts";
import {
  NodeContentSchema,
  QuizItemSchema,
  ResourceKindSchema,
  type EnrichedNode,
  type NodeContent,
  type QuizItem,
  type Resource,
} from "../../src/graph/schema.ts";
import { completeJson } from "../lib/llm.ts";

const root = new URL("../../", import.meta.url);
const path = (f: string) => fileURLToPath(new URL(f, root));

const BATCH_SIZE = 6;
const CONCURRENCY = 6;
const LINK_TIMEOUT_MS = 8_000;
const recheck = process.argv.includes("--check-links");

/** The draft is looser than the final schema: links are not trusted yet. */
const DraftSchema = z.object({
  skills: z.array(
    NodeContentSchema.extend({
      id: z.number().int(),
      resources: z.array(z.object({ title: z.string().min(1), url: z.string(), kind: ResourceKindSchema.catch("docs") })),
      quiz: z.array(QuizItemSchema).min(2).max(3),
    }),
  ),
});

const SYSTEM = "You are a senior engineer and curriculum designer. You answer with a single JSON object and nothing else.";

const prompt = (batch: EnrichedNode[]) => `Write short learning material for each SKILL below. The reader is an IT professional moving into this skill.

For each skill return:
- summary: 1-2 sentences, what it is and what it is used for in practice.
- resources: 2-4 links. Prefer official documentation, specifications and well-known stable pages
  (e.g. the project's own docs site, MDN, Microsoft Learn, the standard body's page, Wikipedia as a last resort).
  Only https URLs you are confident exist. Do not invent deep links: a site's main docs page is better than a guessed sub-page.
  kind: one of docs, tutorial, spec, course, book.
- tasks: one short practical task per grade (max 30 words each): junior (first hands-on use), middle (realistic work task), senior (design / trade-offs / mentoring).
- questions: exactly 3 open self-check questions, from basic to advanced.
- quiz: 3 multiple-choice questions, 4 options each, "answer" is the 0-based index of the correct option, "why" max 20 words.
  Exactly one option must be correct; vary the position of the correct option.

Return {"skills":[{"id":number,"summary":string,"resources":[{"title":string,"url":string,"kind":string}],
"tasks":{"junior":string,"middle":string,"senior":string},"questions":[string,string,string],
"quiz":[{"question":string,"options":[string,string,string,string],"answer":number,"why":string}]}]} with one entry per skill.

SKILLS (id: name [category]):
${batch.map((n) => `${n.id}: ${n.name} [${n.category}]`).join("\n")}`;

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ---- link checks -------------------------------------------------------------

const LinkCheckSchema = z.object({ ok: z.boolean(), status: z.number().int(), finalUrl: z.string().optional(), checkedAt: z.string() });
type LinkCheck = z.infer<typeof LinkCheckSchema>;
const LinksFileSchema = z.record(z.string(), LinkCheckSchema);

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; skill-graph-link-check/1.0)", accept: "text/html,*/*" };

async function checkLink(url: string): Promise<LinkCheck> {
  const checkedAt = new Date().toISOString();
  const attempt = async (method: "HEAD" | "GET") => {
    const res = await fetch(url, { method, redirect: "follow", headers: HEADERS, signal: AbortSignal.timeout(LINK_TIMEOUT_MS) });
    await res.body?.cancel();
    return res;
  };
  try {
    let res = await attempt("HEAD");
    if (!res.ok) res = await attempt("GET"); // many servers reject HEAD
    return { ok: res.ok, status: res.status, finalUrl: res.url, checkedAt };
  } catch {
    return { ok: false, status: 0, checkedAt };
  }
}

const readJsonOr = async <T>(file: string, schema: z.ZodType<T>, fallback: T): Promise<T> => {
  try {
    return schema.parse(JSON.parse(await readFile(path(file), "utf8")));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw err;
  }
};

/**
 * The model puts most correct answers second, which makes the quiz guessable.
 * Move the correct option to a position derived from a hash of (node, question):
 * deterministic, so rebuilds give the same quiz.
 */
function placeAnswer(nodeId: number, index: number, q: QuizItem): QuizItem {
  const target = createHash("sha256").update(`${nodeId}:${index}`).digest()[0]! % q.options.length;
  const others = q.options.filter((_, i) => i !== q.answer);
  const options = [...others.slice(0, target), q.options[q.answer]!, ...others.slice(target)];
  return { ...q, options, answer: target };
}

// ---- run ---------------------------------------------------------------------

const graph = await loadEnrichedGraph();
if (!graph) throw new Error("run `npm run enrich:build` first");
const nodes = [...graph.nodes].sort((a, b) => a.id - b.id);
const batches: EnrichedNode[][] = [];
for (let i = 0; i < nodes.length; i += BATCH_SIZE) batches.push(nodes.slice(i, i + BATCH_SIZE));

const responses = await mapLimit(batches, CONCURRENCY, (batch) =>
  completeJson({ system: SYSTEM, user: prompt(batch), schema: DraftSchema, maxTokens: 8192, temperature: 0.2 }),
);
console.log(`LLM batches: ${responses.length} (${responses.filter((r) => r.cached).length} cached)`);

const drafts = new Map<number, z.infer<typeof DraftSchema>["skills"][number]>();
const unexpected: string[] = [];
responses.forEach(({ data }, i) => {
  const expected = new Set(batches[i]!.map((n) => n.id));
  for (const s of data.skills) {
    if (expected.has(s.id)) drafts.set(s.id, s);
    else unexpected.push(String(s.id));
  }
});

const links = await readJsonOr("data/curation/content.links.json", LinksFileSchema, {});
const urls = [...new Set([...drafts.values()].flatMap((d) => d.resources.map((r) => r.url)))];
const toCheck = urls.filter((u) => recheck || !links[u]);
console.log(`links: ${urls.length} unique, checking ${toCheck.length}`);
const checked = await mapLimit(toCheck, 12, async (u) => [u, await checkLink(u)] as const);
for (const [u, c] of checked) links[u] = c;

const content: Record<string, NodeContent> = {};
interface Row {
  node: EnrichedNode;
  kept: Resource[];
  dropped: { url: string; why: string }[];
}
const rows: Row[] = [];
const missing: EnrichedNode[] = [];
for (const node of nodes) {
  const draft = drafts.get(node.id);
  if (!draft) {
    missing.push(node);
    continue;
  }
  const kept: Resource[] = [];
  const dropped: Row["dropped"] = [];
  for (const r of draft.resources) {
    const check = links[r.url];
    if (!r.url.startsWith("https://")) dropped.push({ url: r.url, why: "not https" });
    else if (!check?.ok) dropped.push({ url: r.url, why: check ? `HTTP ${check.status || "error/timeout"}` : "not checked" });
    else kept.push({ title: r.title, url: r.url, kind: r.kind });
  }
  const { id: _id, ...rest } = draft;
  const quiz = rest.quiz.map((q, i) => placeAnswer(node.id, i, q));
  content[node.id] = NodeContentSchema.parse({ ...rest, resources: kept, quiz });
  rows.push({ node, kept, dropped });
}

await writeFile(path("data/curation/content.json"), `${JSON.stringify(content, null, 2)}\n`);
await writeFile(
  path("data/curation/content.links.json"),
  `${JSON.stringify(Object.fromEntries(Object.entries(links).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`,
);

// ---- review report -----------------------------------------------------------

const keptTotal = rows.reduce((n, r) => n + r.kept.length, 0);
const droppedTotal = rows.reduce((n, r) => n + r.dropped.length, 0);
const noLinks = rows.filter((r) => r.kept.length === 0);
const checkedDates = Object.values(links).map((l) => l.checkedAt.slice(0, 10)).sort();
const esc = (s: string) => s.replaceAll("|", "/");
const report = `# Learning content: review report

Generated by \`npm run enrich:content\` (LLM draft, cached in \`data/cache/llm/\`). Every link was requested over HTTP
(HEAD, then GET; ${LINK_TIMEOUT_MS / 1000} s timeout, redirects followed); links that did not answer 2xx/3xx were dropped.
Links checked: ${checkedDates[0] ?? "-"} … ${checkedDates.at(-1) ?? "-"}. Rerun with \`-- --check-links\` to check again.

- nodes with content: ${rows.length} / ${nodes.length}${missing.length ? ` (missing: ${missing.map((n) => n.name).join(", ")})` : ""}
- links kept: ${keptTotal}; dropped: ${droppedTotal} (${Math.round((100 * droppedTotal) / Math.max(1, keptTotal + droppedTotal))}%)
- nodes left without any link: ${noLinks.length}${noLinks.length ? ` (${noLinks.map((r) => r.node.name).join(", ")})` : ""}
${unexpected.length ? `- unexpected ids in LLM output (ignored): ${unexpected.join(", ")}\n` : ""}
## Dropped links

| Skill | URL | Why |
|---|---|---|
${rows.flatMap((r) => r.dropped.map((d) => `| ${esc(r.node.name)} | ${esc(d.url)} | ${d.why} |`)).join("\n")}

## Kept links per skill

| Skill | Links |
|---|---|
${rows.map((r) => `| ${esc(r.node.name)} | ${r.kept.map((k) => `[${esc(k.title)}](${k.url})`).join("<br>") || "—"} |`).join("\n")}
`;
await mkdir(path("docs/reports"), { recursive: true });
await writeFile(path("docs/reports/content-review.md"), report);
console.log(`content for ${rows.length}/${nodes.length} nodes; links kept ${keptTotal}, dropped ${droppedTotal}; no links: ${noLinks.length}`);
