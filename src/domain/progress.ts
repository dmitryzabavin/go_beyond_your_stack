/**
 * Progress: next step, status changes, and replanning with a diff that
 * explains what happened to the path.
 */
import { randomUUID } from "node:crypto";
import { analyzeGaps, type GapAnalysis } from "./gap.ts";
import { maxGrade } from "./grades.ts";
import { buildPath } from "./path.ts";
import type { LearningPath, PathChange, Profile, Step, StepStatus } from "./profile.ts";
import type { SkillGraph } from "./skill-graph.ts";

export class StepNotFoundError extends Error {
  override name = "StepNotFoundError";
}

/** First open step whose prerequisites in the path are all done. */
export function nextStep(path: LearningPath | null): Step | null {
  if (!path) return null;
  const done = new Set(path.steps.filter((s) => s.status === "done").map((s) => s.skillId));
  return path.steps.find((s) => s.status !== "done" && s.prerequisites.every((p) => done.has(p))) ?? null;
}

/**
 * Sets a step's status. Marking a step done raises the profile's grade in
 * that skill to the step's target, so the skill profile reflects progress.
 */
export function setStepStatus(profile: Profile, skillId: number, status: StepStatus): Profile {
  const step = profile.path?.steps.find((s) => s.skillId === skillId);
  if (!profile.path || !step) throw new StepNotFoundError(`skill ${skillId} is not a step of the path`);

  const steps = profile.path.steps.map((s) => (s.skillId === skillId ? { ...s, status } : s));
  let skills = profile.skills;
  if (status === "done") {
    const existing = skills.find((s) => s.skillId === skillId);
    skills = existing
      ? skills.map((s) => (s.skillId === skillId ? { ...s, grade: maxGrade(s.grade, step.targetGrade) } : s))
      : [...skills, { skillId, grade: step.targetGrade }];
  }
  return { ...profile, skills, path: { ...profile.path, steps } };
}

const openIds = (path: LearningPath | null): number[] =>
  (path?.steps ?? []).filter((s) => s.status !== "done").map((s) => s.skillId);

export function diffPaths(
  before: LearningPath | null,
  after: LearningPath,
  cause: string,
  now: Date = new Date(),
  id: string = randomUUID(),
): PathChange {
  const oldOpen = openIds(before);
  const newOpen = openIds(after);
  const oldSet = new Set(oldOpen);
  const newSet = new Set(newOpen);
  const commonOld = oldOpen.filter((s) => newSet.has(s));
  const commonNew = newOpen.filter((s) => oldSet.has(s));
  return {
    id,
    at: now.toISOString(),
    cause,
    added: newOpen.filter((s) => !oldSet.has(s)),
    removed: oldOpen.filter((s) => !newSet.has(s)),
    keptDone: after.steps.filter((s) => s.status === "done").map((s) => s.skillId),
    reordered: commonOld.some((s, i) => commonNew[i] !== s),
  };
}

export const isEmptyChange = (c: PathChange): boolean => c.added.length === 0 && c.removed.length === 0 && !c.reordered;

export interface ReplanResult {
  profile: Profile;
  analysis: GapAnalysis;
  /** null when nothing changed */
  change: PathChange | null;
}

/**
 * Recomputes gaps and path after any change of goal, skills or overrides.
 * Steps keep their status; the change is recorded in the profile history.
 */
export function replan(graph: SkillGraph, profile: Profile, cause: string, now: Date = new Date()): ReplanResult {
  const analysis = analyzeGaps(graph, profile);
  const path = buildPath(graph, analysis, profile.path, now);
  const change = diffPaths(profile.path, path, cause, now);
  const recorded = profile.path === null || !isEmptyChange(change);
  return {
    profile: { ...profile, path, history: recorded ? [...profile.history, change] : profile.history },
    analysis,
    change: recorded ? change : null,
  };
}
