/**
 * The agent feature (D10). Every capability returns an `AgentResult`:
 * the LLM answer when the call succeeds and passes validation, otherwise a
 * deterministic fallback built from the graph, labelled with the reason.
 * LLM failures are logged and never reach the user as errors.
 */
import type { PathChange, Profile, Step } from "../domain/profile.ts";
import type { SkillGraph } from "../domain/skill-graph.ts";
import { LlmError, UnavailableLlmClient, type FailureReason, type LlmClient } from "../llm/client.ts";
import { coachFallback, coachWithLlm, type CoachNote } from "./coach.ts";
import { explainFallback, explainWithLlm } from "./explain-change.ts";
import { interpretFallback, interpretWithLlm, type GoalInterpretation } from "./interpret-goal.ts";

export type AgentResult<T> =
  | { data: T; source: "llm" }
  | { data: T; source: "fallback"; fallbackReason: FailureReason };

export type LlmMode = "live" | "simulated_outage";

export interface AgentStatus {
  configured: boolean;
  model: string;
  mode: LlmMode;
}

type Log = (msg: string) => void;

export class AgentService {
  readonly #graph: SkillGraph;
  readonly #llm: LlmClient;
  readonly #outage = new UnavailableLlmClient("disabled");
  readonly #log: Log;
  readonly #coachCache = new Map<string, CoachNote>();
  #mode: LlmMode = "live";

  constructor(graph: SkillGraph, llm: LlmClient, log: Log = () => {}) {
    this.#graph = graph;
    this.#llm = llm;
    this.#log = log;
  }

  status(): AgentStatus {
    return { configured: this.#llm.model !== "none", model: this.#llm.model, mode: this.#mode };
  }

  setMode(mode: LlmMode): AgentStatus {
    this.#mode = mode;
    if (mode === "simulated_outage") this.#coachCache.clear(); // show the fallback, not a cached LLM answer
    return this.status();
  }

  interpretGoal(text: string): Promise<AgentResult<GoalInterpretation>> {
    return this.#run(
      "interpret-goal",
      (llm) => interpretWithLlm(llm, this.#graph, text),
      () => interpretFallback(this.#graph, text),
    );
  }

  async coach(profile: Profile, step: Step): Promise<AgentResult<CoachNote>> {
    const key = `${profile.id}:${step.skillId}:${step.targetGrade}:${profile.experienceYears}`;
    const cached = this.#mode === "live" ? this.#coachCache.get(key) : undefined;
    if (cached) return { data: cached, source: "llm" };
    const result = await this.#run(
      "coach",
      (llm) => coachWithLlm(llm, this.#graph, profile, step),
      () => coachFallback(this.#graph, profile, step),
    );
    if (result.source === "llm") this.#coachCache.set(key, result.data);
    return result;
  }

  explainChange(profile: Profile, change: PathChange): Promise<AgentResult<string>> {
    return this.#run(
      "explain-change",
      (llm) => explainWithLlm(llm, this.#graph, profile, change),
      () => explainFallback(this.#graph, change),
    );
  }

  async #run<T>(task: string, withLlm: (llm: LlmClient) => Promise<T>, fallback: () => T): Promise<AgentResult<T>> {
    const llm = this.#mode === "simulated_outage" ? this.#outage : this.#llm;
    try {
      return { data: await withLlm(llm), source: "llm" };
    } catch (err) {
      const reason: FailureReason = err instanceof LlmError ? err.reason : "invalid_output";
      this.#log(`agent ${task}: falling back (${reason}): ${err instanceof Error ? err.message : String(err)}`);
      return { data: fallback(), source: "fallback", fallbackReason: reason };
    }
  }
}
