/**
 * Typed client for the REST API. Types come from the backend itself
 * (`import type` only, nothing from the server ends up in the bundle).
 */
import type { AgentResult, AgentStatus, LlmMode } from "../../src/agent/agent-service.ts";
import type { CoachNote } from "../../src/agent/coach.ts";
import type { GoalInterpretation } from "../../src/agent/interpret-goal.ts";
import type { ProfileView } from "../../src/app/profile-service.ts";
import type { GapOverrides, Goal, ProfileInput, StepStatus } from "../../src/domain/profile.ts";
import type { QuizQuestion, QuizResult } from "../../src/domain/quiz.ts";
import type { RelatedSkill } from "../../src/domain/skill-graph.ts";
import type { EnrichedNode, NodeContent, Role } from "../../src/graph/schema.ts";

export type { AgentResult, AgentStatus, CoachNote, GoalInterpretation, LlmMode, ProfileView, QuizResult };
export type { GapItem } from "../../src/domain/gap.ts";
export type { Grade } from "../../src/domain/grades.ts";
export type { GapReason, Goal, PathChange, Profile, ProfileSkill, Step, StepStatus } from "../../src/domain/profile.ts";
export type { Resource, Role } from "../../src/graph/schema.ts";

/** One entry of `GET /api/skills`. */
export type SkillInfo = Omit<EnrichedNode, "content"> & {
  hasContent: boolean;
  prerequisites: number[];
  related: RelatedSkill[];
};

/** `GET /api/skills/:id/content`: quiz without answers. */
export type SkillContent = Omit<NodeContent, "quiz"> & { quiz: QuizQuestion[] };

export interface ProfileSummary {
  id: string;
  name: string;
  goal: Goal | null;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${url}`, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(res.status, err?.error ?? res.statusText);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const profile = (id: string) => `/profiles/${encodeURIComponent(id)}`;

export const api = {
  skills: () => call<SkillInfo[]>("GET", "/skills"),
  roles: () => call<Role[]>("GET", "/roles"),
  skillContent: (skillId: number) => call<SkillContent>("GET", `/skills/${skillId}/content`),

  profiles: () => call<ProfileSummary[]>("GET", "/profiles"),
  profile: (id: string) => call<ProfileView>("GET", profile(id)),
  createProfile: (input: ProfileInput) => call<ProfileView>("POST", "/profiles", input),
  updateProfile: (id: string, input: ProfileInput) => call<ProfileView>("PUT", profile(id), input),
  deleteProfile: (id: string) => call<void>("DELETE", profile(id)),
  setGoal: (id: string, goal: Goal, extraSkillIds: number[]) =>
    call<ProfileView>("POST", `${profile(id)}/goal`, { goal, extraSkillIds }),
  setGapOverrides: (id: string, overrides: GapOverrides) =>
    call<ProfileView>("PUT", `${profile(id)}/gap-overrides`, overrides),
  rebuildPath: (id: string) => call<ProfileView>("POST", `${profile(id)}/path`),
  setStepStatus: (id: string, skillId: number, status: StepStatus) =>
    call<ProfileView>("PATCH", `${profile(id)}/path/steps/${skillId}`, { status }),
  submitQuiz: (id: string, skillId: number, answers: (number | null)[]) =>
    call<{ result: QuizResult; view: ProfileView }>("POST", `${profile(id)}/path/steps/${skillId}/quiz`, { answers }),

  agentStatus: () => call<AgentStatus>("GET", "/agent/status"),
  setMode: (mode: LlmMode) => call<AgentStatus>("PUT", "/agent/mode", { mode }),
  interpretGoal: (text: string) => call<AgentResult<GoalInterpretation>>("POST", "/agent/interpret-goal", { text }),
  coach: (id: string, skillId: number, fresh = false) =>
    call<AgentResult<CoachNote>>("GET", `${profile(id)}/path/steps/${skillId}/coach${fresh ? "?fresh=true" : ""}`),
  explain: (id: string, changeId: string) =>
    call<AgentResult<string>>("POST", `${profile(id)}/history/${encodeURIComponent(changeId)}/explain`),
};
