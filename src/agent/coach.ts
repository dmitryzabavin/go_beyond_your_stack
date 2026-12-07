/**
 * Step coach: what to learn for one path step, tailored to the person's
 * experience and to skills they already know. No links (an LLM invents them).
 */
import { z } from "zod";
import type { GapReason, Profile, Step } from "../domain/profile.ts";
import type { SkillGraph } from "../domain/skill-graph.ts";
import type { LlmClient } from "../llm/client.ts";

export const CoachNoteSchema = z.object({
  summary: z.string().min(1).max(600),
  learn: z.array(z.string().min(1).max(200)).min(2).max(7),
  miniProject: z.string().min(1).max(500),
  checkQuestion: z.string().min(1).max(300),
});
export type CoachNote = z.infer<typeof CoachNoteSchema>;

export function describeReason(graph: SkillGraph, r: GapReason): string {
  switch (r.kind) {
    case "goal":
      return `it is part of the goal (weight ${r.weight.toFixed(2)}, sources: ${r.sources.join(", ")})`;
    case "prerequisite":
      return `${graph.name(r.of)} builds on it`;
    case "manual":
      return "you added it to your gap list";
  }
}

interface StepContext {
  name: string;
  category: string;
  prerequisites: string[];
  knownRelated: string[];
  reasons: string[];
}

function context(graph: SkillGraph, profile: Profile, step: Step): StepContext {
  const known = new Set(profile.skills.filter((s) => s.grade !== "none").map((s) => s.skillId));
  const node = graph.node(step.skillId);
  return {
    name: node.name,
    category: node.category,
    prerequisites: graph.directPrerequisites(step.skillId).map((id) => graph.name(id)),
    knownRelated: graph
      .related(step.skillId)
      .filter((r) => known.has(r.id))
      .map((r) => graph.name(r.id)),
    reasons: step.reasons.map((r) => describeReason(graph, r)),
  };
}

export async function coachWithLlm(llm: LlmClient, graph: SkillGraph, profile: Profile, step: Step): Promise<CoachNote> {
  const c = context(graph, profile, step);
  const known = profile.skills
    .filter((s) => s.grade !== "none")
    .map((s) => `${graph.name(s.skillId)} (${s.grade})`)
    .join(", ");
  return llm.completeJson({
    system: "You are a pragmatic senior mentor. Answer with one JSON object and nothing else. Never include URLs.",
    schema: CoachNoteSchema,
    temperature: 0.4,
    user: `Learner: ${profile.experienceYears} years of experience; knows: ${known || "nothing listed yet"}.
Next step: reach ${step.targetGrade} level in ${c.name} (${c.category}).
Why it is in the path: ${c.reasons.join("; ")}.
Prerequisites: ${c.prerequisites.join(", ") || "none"}. Related skills the learner already knows: ${c.knownRelated.join(", ") || "none"}.

Write a short, concrete plan for this step that builds on what the learner already knows:
{"summary": "2-3 sentences", "learn": ["3-6 concrete topics"], "miniProject": "one small project to practise", "checkQuestion": "one question to check the step is done"}`,
  });
}

/** Template plan from graph data: always available, never wrong, less specific. */
export function coachFallback(graph: SkillGraph, profile: Profile, step: Step): CoachNote {
  const c = context(graph, profile, step);
  const learn = [`Core concepts and typical use cases of ${c.name}`];
  if (c.prerequisites.length) learn.push(`How ${c.name} builds on ${c.prerequisites.join(" and ")}`);
  if (c.knownRelated.length) learn.push(`How ${c.name} fits together with ${c.knownRelated.slice(0, 2).join(" and ")}, which you already know`);
  learn.push(`Practise until you can use ${c.name} at ${step.targetGrade} level without guidance`);
  return {
    summary: `${c.name} (${c.category}) is in your path because ${c.reasons.join("; ")}. Target: ${step.targetGrade}.`,
    learn,
    miniProject: `Build a small piece of work that uses ${c.name}${c.knownRelated[0] ? ` together with ${c.knownRelated[0]}` : ""}, and write down what you would do differently next time.`,
    checkQuestion: `Can you explain when to use ${c.name}, when not to, and show an example you built?`,
  };
}
