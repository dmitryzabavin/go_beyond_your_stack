/**
 * Build-time LLM access: the shared client (src/llm/client.ts) plus a file
 * cache under `data/cache/llm/`. The cache is committed, so enrichment
 * builds are reproducible without an API key.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { z } from "zod";
import { createLlmClient, LlmError, loadDotEnv, type JsonRequest } from "../../src/llm/client.ts";

const CACHE_DIR = fileURLToPath(new URL("../../data/cache/llm/", import.meta.url));

interface CacheEntry {
  model: string;
  system: string;
  user: string;
  content: string;
  createdAt: string;
}

loadDotEnv();
const model = process.env.LLM_MODEL || "deepseek-chat";
const client = createLlmClient(process.env, { timeoutMs: 120_000 });

function cacheKey(system: string, user: string): string {
  return createHash("sha256").update(JSON.stringify({ model, system, user })).digest("hex");
}

async function readCache(key: string): Promise<CacheEntry | null> {
  try {
    return JSON.parse(await readFile(`${CACHE_DIR}${key}.json`, "utf8")) as CacheEntry;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

/**
 * Returns a schema-valid JSON response, from cache when possible.
 * Invalid responses are never cached.
 */
export async function completeJson<S extends z.ZodType>(
  req: JsonRequest<S>,
): Promise<{ data: z.infer<S>; cached: boolean }> {
  const key = cacheKey(req.system, req.user);
  const hit = await readCache(key);
  if (hit) {
    const parsed = req.schema.safeParse(JSON.parse(hit.content));
    if (!parsed.success) throw new LlmError("invalid_output", `cached response ${key} no longer matches the schema`);
    return { data: parsed.data, cached: true };
  }
  if (client.model === "none") {
    throw new LlmError("no_key", "LLM_API_KEY is not set and the response is not cached. Copy .env.example to .env and add a key.");
  }
  const data = await client.completeJson({ temperature: 0, maxTokens: 4096, ...req });
  await mkdir(CACHE_DIR, { recursive: true });
  const entry: CacheEntry = { model, system: req.system, user: req.user, content: JSON.stringify(data), createdAt: new Date().toISOString() };
  await writeFile(`${CACHE_DIR}${key}.json`, `${JSON.stringify(entry, null, 2)}\n`, "utf8");
  return { data, cached: false };
}
