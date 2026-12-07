import type { AgentResult } from "../api.ts";

const REASONS: Record<string, string> = {
  disabled: "switched off",
  timeout: "LLM timed out",
  http_error: "LLM error",
  invalid_output: "invalid LLM answer",
  no_key: "no API key",
};

/** Where an agent answer came from: the LLM, or the graph-based fallback (and why). */
export function SourceBadge({ result }: { result: Pick<AgentResult<unknown>, "source"> & { fallbackReason?: string } }) {
  if (result.source === "llm") return <span className="badge badge-ai" title="Answer from the LLM, validated">AI</span>;
  const reason = result.fallbackReason ? REASONS[result.fallbackReason] ?? result.fallbackReason : undefined;
  return (
    <span className="badge badge-fallback" title="Answer built from the skill graph without the LLM">
      Fallback{reason ? ` · ${reason}` : ""}
    </span>
  );
}
