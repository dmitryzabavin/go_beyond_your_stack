/**
 * LLM client for any OpenAI-compatible API (default: DeepSeek), configured
 * with LLM_API_KEY, LLM_BASE_URL and LLM_MODEL. Every response is parsed as
 * JSON and validated with a zod schema; every failure becomes an `LlmError`
 * with a machine-readable reason, so callers can fall back deterministically.
 */
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import type { z } from "zod";

export type FailureReason = "timeout" | "http_error" | "invalid_output" | "disabled" | "no_key";

export class LlmError extends Error {
  override name = "LlmError";
  readonly reason: FailureReason;

  constructor(reason: FailureReason, message: string, options?: ErrorOptions) {
    super(message, options);
    this.reason = reason;
  }
}

export interface JsonRequest<S extends z.ZodType> {
  /** must mention JSON (JSON-mode requirement of OpenAI-compatible APIs) */
  system: string;
  user: string;
  schema: S;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

export interface LlmClient {
  readonly model: string;
  /** @throws LlmError */
  completeJson<S extends z.ZodType>(req: JsonRequest<S>): Promise<z.infer<S>>;
}

/** Loads `.env` from the project root if present; real env vars win. */
export function loadDotEnv(): void {
  try {
    process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));
  } catch {
    // no .env file: rely on the process environment
  }
}

export class OpenAiCompatibleClient implements LlmClient {
  readonly model: string;
  readonly #client: OpenAI;
  readonly #timeoutMs: number;

  constructor(opts: { apiKey: string; baseURL: string; model: string; timeoutMs?: number; maxRetries?: number }) {
    this.model = opts.model;
    this.#timeoutMs = opts.timeoutMs ?? 20_000;
    this.#client = new OpenAI({
      apiKey: opts.apiKey,
      baseURL: opts.baseURL,
      timeout: this.#timeoutMs,
      maxRetries: opts.maxRetries ?? 1,
    });
  }

  async completeJson<S extends z.ZodType>(req: JsonRequest<S>): Promise<z.infer<S>> {
    let content: string | null | undefined;
    try {
      const completion = await this.#client.chat.completions.create(
        {
          model: this.model,
          temperature: req.temperature ?? 0.2,
          max_tokens: req.maxTokens ?? 2048,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: req.system },
            { role: "user", content: req.user },
          ],
        },
        { timeout: req.timeoutMs ?? this.#timeoutMs },
      );
      content = completion.choices[0]?.message.content;
    } catch (err) {
      if (err instanceof OpenAI.APIConnectionTimeoutError) throw new LlmError("timeout", "LLM request timed out", { cause: err });
      const status = err instanceof OpenAI.APIError ? ` (HTTP ${err.status ?? "?"})` : "";
      throw new LlmError("http_error", `LLM request failed${status}`, { cause: err });
    }
    if (!content) throw new LlmError("invalid_output", "LLM returned an empty response");

    let json: unknown;
    try {
      json = JSON.parse(content);
    } catch (err) {
      throw new LlmError("invalid_output", "LLM returned invalid JSON", { cause: err });
    }
    const parsed = req.schema.safeParse(json);
    if (!parsed.success) {
      throw new LlmError("invalid_output", `LLM response failed validation: ${parsed.error.message.slice(0, 300)}`);
    }
    return parsed.data;
  }
}

/** Always fails: used when no key is configured or to simulate an outage. */
export class UnavailableLlmClient implements LlmClient {
  readonly model = "none";
  readonly #reason: FailureReason;

  constructor(reason: FailureReason) {
    this.#reason = reason;
  }

  async completeJson<S extends z.ZodType>(_req: JsonRequest<S>): Promise<z.infer<S>> {
    throw new LlmError(this.#reason, `LLM unavailable (${this.#reason})`);
  }
}

/** Client from LLM_* environment variables, or an unavailable one without a key. */
export function createLlmClient(env: NodeJS.ProcessEnv = process.env, opts: { timeoutMs?: number } = {}): LlmClient {
  const apiKey = env.LLM_API_KEY;
  if (!apiKey) return new UnavailableLlmClient("no_key");
  return new OpenAiCompatibleClient({
    apiKey,
    baseURL: env.LLM_BASE_URL || "https://api.deepseek.com",
    model: env.LLM_MODEL || "deepseek-chat",
    ...opts,
  });
}
