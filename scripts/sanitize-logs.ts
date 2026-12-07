/**
 * Prepares coding-agent session logs for submission.
 *
 *   node scripts/sanitize-logs.ts <out-dir> <session.jsonl | notes.md>...
 *
 * - .jsonl (Claude Code session): keeps only conversation records (user,
 *   assistant, system) and only their content fields; drops account,
 *   credential, request and file-snapshot records entirely. Writes the
 *   sanitized .jsonl plus a readable .md transcript.
 * - .md (e.g. agent memory notes): text replacements only.
 *
 * Every string is scrubbed of local paths, user/author names, e-mails and
 * account ids. The run fails if anything that looks like a secret or a
 * leftover identifier remains.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

const [outDir, ...inputs] = process.argv.slice(2);
if (!outDir || inputs.length === 0) {
  console.error("usage: node scripts/sanitize-logs.ts <out-dir> <file>...");
  process.exit(1);
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

// ---- scrubbing ---------------------------------------------------------------

const sep = String.raw`[\\/]+`;
const workspace = ["Dmitry Zabavin", "DATA SCIENCE", "Proxify", "go beyond your stack"].join(sep);
const RULES: [RegExp, string][] = [
  [new RegExp(String.raw`[a-z]:${sep}${workspace}`, "gi"), "<workspace>"],
  [new RegExp(String.raw`/[a-z]/${workspace}`, "gi"), "<workspace>"],
  [new RegExp(String.raw`[a-z]:${sep}Users${sep}(?:Strawberry|STRAWB~1)`, "gi"), "<home>"],
  [/\/c\/Users\/(?:Strawberry|STRAWB~1)/gi, "<home>"],
  [/[a-z]--Dmitry-Zabavin-DATA-SCIENCE-Proxify-go-beyond-your-stack/gi, "<project-slug>"],
  [/[\w.+-]+@(?!anthropic\.com\b)[\w-]+(?:\.[\w-]+)+/g, "<email>"],
  [/dmitryzabavin/gi, "<github-user>"],
  [/Dmitry\s+Zabavin|Zabavin/gi, "<author>"],
  [/STRAWB~1|Strawberry/gi, "<user>"],
];

const extraIds = new Set<string>();

function scrub(text: string): string {
  let s = text;
  for (const [re, by] of RULES) s = s.replace(re, by);
  for (const id of extraIds) s = s.replaceAll(id, "<account-id>");
  return s;
}

function scrubDeep(value: Json): Json {
  if (typeof value === "string") return scrub(value);
  if (Array.isArray(value)) return value.map(scrubDeep);
  if (value && typeof value === "object") {
    const out: { [k: string]: Json } = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === "signature") continue; // opaque thinking signatures: no content, only bulk
      out[k] = scrubDeep(v);
    }
    return out;
  }
  return value;
}

// ---- checks ------------------------------------------------------------------

const LEAKS: [string, RegExp][] = [
  ["API key", /\bsk-[A-Za-z0-9_-]{16,}/],
  ["LLM key value", /LLM_API_KEY\s*=\s*[A-Za-z0-9_-]{8,}/],
  ["bearer token", /Bearer\s+[A-Za-z0-9._-]{16,}/],
  ["e-mail", /[\w.+-]+@(?!anthropic\.com\b)[\w-]+\.[a-z]{2,}/i],
  ["user name", /Strawberry|STRAWB~1|Zabavin/i],
];

function check(name: string, text: string): void {
  const problems = LEAKS.filter(([, re]) => re.test(text)).map(([label]) => label);
  for (const id of extraIds) if (text.includes(id)) problems.push("account id");
  if (problems.length) throw new Error(`${name}: possible leak left: ${problems.join(", ")}`);
}

// ---- Claude Code session -----------------------------------------------------

const KEEP_TYPES = new Set(["user", "assistant", "system"]);
const KEEP_FIELDS = ["type", "uuid", "parentUuid", "timestamp", "isSidechain", "isCompactSummary", "message", "subtype", "content"];

const isObj = (v: Json | undefined): v is { [k: string]: Json } => typeof v === "object" && v !== null && !Array.isArray(v);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}… [${s.length - n} more chars]` : s);
const fence = (s: string) => `\n\`\`\`\n${s.replaceAll("```", "ʼʼʼ")}\n\`\`\`\n`;
const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;

function renderBlocks(role: string, content: Json): string[] {
  if (typeof content === "string") {
    const text = content.replace(REMINDER, "").trim();
    return text ? [`**${role}:** ${text}`] : [];
  }
  if (!Array.isArray(content)) return [];
  const out: string[] = [];
  for (const b of content) {
    if (!isObj(b)) continue;
    if (b.type === "text" && typeof b.text === "string") {
      const text = b.text.replace(REMINDER, "").trim();
      if (text) out.push(`**${role}:** ${text}`);
    } else if (b.type === "tool_use") {
      out.push(`*tool* \`${String(b.name)}\`${fence(clip(JSON.stringify(b.input, null, 1), 700))}`);
    } else if (b.type === "tool_result") {
      const raw = typeof b.content === "string" ? b.content : JSON.stringify(b.content);
      out.push(`*result*${fence(clip(raw.replace(REMINDER, "").trim(), 400))}`);
    }
  }
  return out;
}

async function sanitizeSession(file: string): Promise<void> {
  const lines = (await readFile(file, "utf8")).split("\n").filter(Boolean);
  const records = lines.map((l) => JSON.parse(l) as { [k: string]: Json });

  // account / organization ids are replaced wherever they appear
  for (const r of records) {
    for (const k of ["accountUuid", "organizationUuid"]) {
      const v = r[k];
      if (typeof v === "string" && v.length >= 8) extraIds.add(v);
    }
  }

  const kept = records
    .filter((r) => typeof r.type === "string" && KEEP_TYPES.has(r.type))
    .map((r) => {
      const slim: { [k: string]: Json } = {};
      for (const k of KEEP_FIELDS) if (r[k] !== undefined) slim[k] = r[k];
      return scrubDeep(slim) as { [k: string]: Json };
    });

  const name = basename(file, ".jsonl");
  const jsonl = `${kept.map((r) => JSON.stringify(r)).join("\n")}\n`;
  const md = [
    `# Claude Code session ${name.slice(0, 8)}`,
    "",
    "Sanitized transcript: local paths, names, e-mails and account ids replaced; system reminders and",
    "internal records removed; long tool inputs and results clipped. Full sanitized records: the .jsonl next to this file.",
    "",
    ...kept.flatMap((r) => {
      const msg = r.message;
      if (r.isCompactSummary === true && isObj(msg)) return [`---\n**[context compacted; summary follows]**\n`, ...renderBlocks("summary", msg.content ?? null)];
      if (!isObj(msg)) return [];
      const role = r.type === "assistant" ? "Claude" : "User";
      return renderBlocks(role, msg.content ?? null);
    }),
  ].join("\n\n");

  check(`${name}.jsonl`, jsonl);
  check(`${name}.md`, md);
  await writeFile(join(outDir!, `session-${name.slice(0, 8)}.jsonl`), jsonl);
  await writeFile(join(outDir!, `session-${name.slice(0, 8)}.md`), md);
  console.log(`${basename(file)}: ${records.length} records -> ${kept.length} kept`);
}

async function sanitizeText(file: string): Promise<void> {
  const text = scrub(await readFile(file, "utf8"));
  check(basename(file), text);
  await writeFile(join(outDir!, basename(file)), text);
  console.log(`${basename(file)}: scrubbed`);
}

await mkdir(outDir, { recursive: true });
// sessions first, so their account ids are known when scrubbing notes
for (const f of [...inputs].sort((a, b) => Number(b.endsWith(".jsonl")) - Number(a.endsWith(".jsonl")))) {
  await (f.endsWith(".jsonl") ? sanitizeSession(f) : sanitizeText(f));
}
