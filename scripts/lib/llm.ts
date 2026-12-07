/**
 * Build-time LLM client for any OpenAI-compatible API (default: DeepSeek),
 * configured with LLM_API_KEY, LLM_BASE_URL and LLM_MODEL.
 *
 * Every response is validated with a zod schema and cached on disk under
 * `data/cache/llm/`. The cache is committed, so enrichment builds are
 * reproducible without an API key.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import type { z } from "zod";

const CACHE_DIR = fileURLToPath(new URL("../../data/cache/llm/", import.meta.url));

export class LlmUnavailableError extends Error {
  override name = "LlmUnavailableError";
}

export class LlmResponseError extends Error {
  override name = "LlmResponseError";
}

interface CacheEntry {
  model: string;
  system: string;
  user: string;
  content: string;
  createdAt: string;
}

function loadEnv(): void {
  try {
    process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));
  } catch {
    // no .env file: rely on the process environment
  }
}

loadEnv();

// Any OpenAI-compatible provider works; DeepSeek is the default.
const model = process.env.LLM_MODEL || "deepseek-chat";

let client: OpenAI | undefined;
function getClient(): OpenAI {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) {
    throw new LlmUnavailableError(
      "LLM_API_KEY is not set and the response is not cached. Copy .env.example to .env and add a key.",
    );
  }
  client ??= new OpenAI({
    apiKey,
    baseURL: process.env.LLM_BASE_URL || "https://api.deepseek.com",
    timeout: 120_000,
    maxRetries: 2,
  });
  return client;
}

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

async function writeCache(key: string, entry: CacheEntry): Promise<void> {
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(`${CACHE_DIR}${key}.json`, `${JSON.stringify(entry, null, 2)}\n`, "utf8");
}

function parseContent<S extends z.ZodType>(schema: S, content: string): z.infer<S> {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new LlmResponseError(`LLM returned invalid JSON: ${content.slice(0, 200)}`);
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    throw new LlmResponseError(`LLM response failed validation: ${result.error.message}`);
  }
  return result.data;
}

export interface JsonRequest<S extends z.ZodType> {
  /** System prompt. Must mention JSON (DeepSeek JSON mode requirement). */
  system: string;
  user: string;
  schema: S;
  /** Upper bound for the response length (DeepSeek default is 4096). */
  maxTokens?: number;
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
  if (hit) return { data: parseContent(req.schema, hit.content), cached: true };

  const completion = await getClient().chat.completions.create({
    model,
    temperature: 0,
    max_tokens: req.maxTokens ?? 4096,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: req.system },
      { role: "user", content: req.user },
    ],
  });
  const content = completion.choices[0]?.message.content;
  if (!content) throw new LlmResponseError("LLM returned an empty response");

  const data = parseContent(req.schema, content);
  await writeCache(key, {
    model,
    system: req.system,
    user: req.user,
    content,
    createdAt: new Date().toISOString(),
  });
  return { data, cached: false };
}
