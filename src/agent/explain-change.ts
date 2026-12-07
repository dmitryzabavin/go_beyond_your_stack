/** Replan explainer: a recorded path change -> a short plain-language explanation. */
import { z } from "zod";
import type { PathChange, Profile } from "../domain/profile.ts";
import type { SkillGraph } from "../domain/skill-graph.ts";
import type { LlmClient } from "../llm/client.ts";
import { describeGoal } from "../app/profile-service.ts";
import { nextStep } from "../domain/progress.ts";

const names = (graph: SkillGraph, ids: number[]) => ids.map((id) => graph.name(id));
const list = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export async function explainWithLlm(llm: LlmClient, graph: SkillGraph, profile: Profile, change: PathChange): Promise<string> {
  const next = nextStep(profile.path);
  const answer = await llm.completeJson({
    system: "You explain changes in a learning plan to the learner. Answer with one JSON object and nothing else.",
    schema: z.object({ text: z.string().min(1).max(700) }),
    temperature: 0.3,
    user: `Current goal: ${describeGoal(profile.goal, graph)}.
What happened: ${change.cause}.
Steps added: ${names(graph, change.added).join(", ") || "none"}.
Steps removed: ${names(graph, change.removed).join(", ") || "none"}.
Completed steps kept: ${names(graph, change.keptDone).join(", ") || "none"}.
Order changed: ${change.reordered ? "yes" : "no"}.
Next step in the plan now: ${next ? graph.name(next.skillId) : "none (plan complete)"}.

In 2-3 friendly sentences, tell the learner what changed in their plan and why, and what the next step is. Use only the facts above.
{"text": "..."}`,
  });
  return answer.text;
}

export function explainFallback(graph: SkillGraph, change: PathChange): string {
  const parts = [`Because ${change.cause}, your plan was updated.`];
  const added = names(graph, change.added);
  const removed = names(graph, change.removed);
  const kept = names(graph, change.keptDone);
  if (added.length) parts.push(`New steps: ${list(added)}.`);
  if (removed.length) parts.push(`No longer needed: ${list(removed)}.`);
  if (change.reordered) parts.push("Some steps moved so prerequisites still come first.");
  if (kept.length) parts.push(`Your completed steps (${list(kept)}) are kept.`);
  return parts.join(" ");
}
