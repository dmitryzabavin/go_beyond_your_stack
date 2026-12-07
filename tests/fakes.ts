import type { z } from "zod";
import { LlmError, type JsonRequest, type LlmClient } from "../src/llm/client.ts";

/** LLM stub: `answer` returns the raw JSON the "model" would produce; the schema still validates it. */
export class FakeLlm implements LlmClient {
  readonly model = "fake";
  readonly calls: JsonRequest<z.ZodType>[] = [];
  readonly #answer: (req: JsonRequest<z.ZodType>) => unknown;

  constructor(answer: (req: JsonRequest<z.ZodType>) => unknown) {
    this.#answer = answer;
  }

  async completeJson<S extends z.ZodType>(req: JsonRequest<S>): Promise<z.infer<S>> {
    this.calls.push(req);
    const parsed = req.schema.safeParse(this.#answer(req));
    if (!parsed.success) throw new LlmError("invalid_output", "fake answer failed validation");
    return parsed.data;
  }
}

export const timingOutLlm = new FakeLlm(() => {
  throw new LlmError("timeout", "simulated timeout");
});
