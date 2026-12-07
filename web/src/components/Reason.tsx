import type { GapReason } from "../api.ts";
import { useCatalog } from "../catalog.ts";

const SOURCE_NAMES: Record<string, string> = {
  "so-survey-2025": "Stack Overflow Developer Survey 2025",
  "onet-31.0": "O*NET 31.0",
  curated: "curated",
  "llm:deepseek": "LLM (reviewed)",
  starter: "starter graph",
};

/** Why a skill is a gap / a step, with provenance on hover. */
export function Reason({ reason }: { reason: GapReason }) {
  const catalog = useCatalog();
  switch (reason.kind) {
    case "goal":
      return (
        <span className="chip reason-goal" title={`Sources: ${reason.sources.map((s) => SOURCE_NAMES[s] ?? s).join(", ")}`}>
          goal · {reason.weight.toFixed(2)}
        </span>
      );
    case "prerequisite":
      return <span className="chip reason-prereq">needed for {catalog.name(reason.of)}</span>;
    case "manual":
      return <span className="chip reason-manual">added by you</span>;
  }
}
