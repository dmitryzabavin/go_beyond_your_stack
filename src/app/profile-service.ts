/**
 * Use cases over profiles: every mutation validates against the graph,
 * replans, records what changed and persists. The server and the seed
 * script call only this layer.
 */
import { randomUUID } from "node:crypto";
import { analyzeGaps, type GapItem } from "../domain/gap.ts";
import type { GapOverrides, Goal, GoalChange, PathChange, Profile, ProfileInput, Step, StepStatus } from "../domain/profile.ts";
import { nextStep, replan, setStepStatus, StepNotFoundError } from "../domain/progress.ts";
import { scoreQuiz, type QuizResult } from "../domain/quiz.ts";
import type { SkillGraph } from "../domain/skill-graph.ts";
import type { ProfileRepository } from "../storage/profile-repository.ts";
import { DomainValidationError, NotFoundError } from "./errors.ts";

/** Everything the UI needs to render a profile in one response. */
export interface ProfileView {
  profile: Profile;
  gaps: GapItem[];
  satisfied: GapItem[];
  nextStep: Step | null;
  /** the change caused by this request, if the path changed */
  change: PathChange | null;
}

export class ProfileService {
  readonly #graph: SkillGraph;
  readonly #repo: ProfileRepository;
  readonly #now: () => Date;

  constructor(graph: SkillGraph, repo: ProfileRepository, now: () => Date = () => new Date()) {
    this.#graph = graph;
    this.#repo = repo;
    this.#now = now;
  }

  list(): Promise<Profile[]> {
    return this.#repo.list();
  }

  async view(id: string): Promise<ProfileView> {
    return this.#view(await this.#get(id), null);
  }

  async create(input: ProfileInput): Promise<ProfileView> {
    this.#validate(input);
    const profile: Profile = {
      id: randomUUID(),
      ...input,
      gapOverrides: { add: [], remove: [] },
      path: null,
      history: [],
    };
    return this.#replanAndSave(profile, "profile created");
  }

  async update(id: string, input: ProfileInput): Promise<ProfileView> {
    this.#validate(input);
    const current = await this.#get(id);
    const cause = describeUpdate(current, input, this.#graph);
    return this.#replanAndSave({ ...current, ...input }, cause);
  }

  async delete(id: string): Promise<void> {
    if (!(await this.#repo.delete(id))) throw new NotFoundError(`profile ${id} not found`);
  }

  async setGapOverrides(id: string, overrides: GapOverrides): Promise<ProfileView> {
    for (const skillId of [...overrides.add, ...overrides.remove]) this.#requireSkill(skillId);
    const current = await this.#get(id);
    const names = (ids: number[]) => ids.map((s) => this.#graph.name(s)).join(", ");
    const added = overrides.add.filter((s) => !current.gapOverrides.add.includes(s));
    const removed = overrides.remove.filter((s) => !current.gapOverrides.remove.includes(s));
    const cause = [added.length && `added ${names(added)}`, removed.length && `removed ${names(removed)}`]
      .filter(Boolean)
      .join("; ");
    return this.#replanAndSave({ ...current, gapOverrides: overrides }, `gap list edited${cause ? `: ${cause}` : ""}`);
  }

  /** Apply an interpreted goal: the goal itself plus its extra skills as manual gap items. */
  async setGoal(id: string, { goal, extraSkillIds }: GoalChange): Promise<ProfileView> {
    validateGoal(this.#graph, goal);
    for (const skillId of extraSkillIds) this.#requireSkill(skillId);
    const current = await this.#get(id);
    const gapOverrides: GapOverrides = {
      add: [...new Set([...current.gapOverrides.add, ...extraSkillIds])],
      remove: current.gapOverrides.remove.filter((s) => !extraSkillIds.includes(s)),
    };
    const extras = extraSkillIds.length ? `; added ${extraSkillIds.map((s) => this.#graph.name(s)).join(", ")}` : "";
    return this.#replanAndSave(
      { ...current, goal, gapOverrides },
      `goal changed to ${describeGoal(goal, this.#graph)}${extras}`,
    );
  }

  async rebuildPath(id: string): Promise<ProfileView> {
    return this.#replanAndSave(await this.#get(id), "path rebuilt");
  }

  async setStepStatus(id: string, skillId: number, status: StepStatus): Promise<ProfileView> {
    const updated = setStepStatus(await this.#get(id), skillId, status);
    return this.#replanAndSave(updated, `${this.#graph.name(skillId)} marked ${status.replace("_", " ")}`);
  }

  /** Optional self-check: score the quiz of a path step and remember the result on the step. */
  async submitQuiz(id: string, skillId: number, answers: (number | null)[]): Promise<{ result: QuizResult; view: ProfileView }> {
    const profile = await this.#get(id);
    const path = profile.path;
    if (!path?.steps.some((s) => s.skillId === skillId)) throw new StepNotFoundError(`skill ${skillId} is not a step of the path`);
    const content = this.#graph.node(skillId).content;
    if (!content) throw new NotFoundError(`no quiz for ${this.#graph.name(skillId)}`);
    const result = scoreQuiz(content, answers);
    const quiz = { score: result.score, total: result.total, at: this.#now().toISOString() };
    const updated: Profile = { ...profile, path: { ...path, steps: path.steps.map((s) => (s.skillId === skillId ? { ...s, quiz } : s)) } };
    await this.#repo.save(updated);
    return { result, view: this.#view(updated, null) };
  }

  /** Persist an agent's explanation on a recorded change. */
  async attachExplanation(id: string, changeId: string, explanation: NonNullable<PathChange["explanation"]>): Promise<Profile> {
    const profile = await this.#get(id);
    if (!profile.history.some((c) => c.id === changeId)) throw new NotFoundError(`change ${changeId} not found`);
    const updated = { ...profile, history: profile.history.map((c) => (c.id === changeId ? { ...c, explanation } : c)) };
    await this.#repo.save(updated);
    return updated;
  }

  async get(id: string): Promise<Profile> {
    return this.#get(id);
  }

  async #get(id: string): Promise<Profile> {
    const p = await this.#repo.get(id);
    if (!p) throw new NotFoundError(`profile ${id} not found`);
    return p;
  }

  async #replanAndSave(profile: Profile, cause: string): Promise<ProfileView> {
    const { profile: planned, change } = replan(this.#graph, profile, cause, this.#now());
    await this.#repo.save(planned);
    return this.#view(planned, change);
  }

  #view(profile: Profile, change: PathChange | null): ProfileView {
    const { gaps, satisfied } = analyzeGaps(this.#graph, profile);
    return { profile, gaps, satisfied, nextStep: nextStep(profile.path), change };
  }

  #requireSkill(id: number): void {
    if (!this.#graph.has(id)) throw new DomainValidationError(`unknown skill ${id}`);
  }

  #validate(input: ProfileInput): void {
    const seen = new Set<number>();
    for (const s of input.skills) {
      this.#requireSkill(s.skillId);
      if (seen.has(s.skillId)) throw new DomainValidationError(`skill ${s.skillId} listed twice`);
      seen.add(s.skillId);
    }
    if (input.goal) validateGoal(this.#graph, input.goal);
  }
}

export function validateGoal(graph: SkillGraph, goal: Goal): void {
  if (goal.kind === "role") {
    if (!graph.role(goal.roleId)) throw new DomainValidationError(`unknown role ${goal.roleId}`);
  } else {
    for (const id of goal.skillIds) if (!graph.has(id)) throw new DomainValidationError(`unknown skill ${id}`);
  }
}

const goalKey = (g: Goal | null) => JSON.stringify(g);

/** Human-readable cause for the change history. */
function describeUpdate(before: Profile, after: ProfileInput, graph: SkillGraph): string {
  const causes: string[] = [];
  if (goalKey(before.goal) !== goalKey(after.goal)) causes.push(`goal changed to ${describeGoal(after.goal, graph)}`);
  const grades = (p: { skills: { skillId: number; grade: string }[] }) =>
    JSON.stringify([...p.skills].sort((a, b) => a.skillId - b.skillId).map((s) => [s.skillId, s.grade]));
  if (grades(before) !== grades(after)) causes.push("skills updated");
  return causes.join("; ") || "profile updated";
}

export function describeGoal(goal: Goal | null, graph: SkillGraph): string {
  if (!goal) return "none";
  switch (goal.kind) {
    case "role":
      return `${goal.targetGrade} ${graph.role(goal.roleId)?.name ?? goal.roleId}`;
    case "stack":
      return `${goal.label} (${goal.targetGrade})`;
    case "project":
      return `project "${goal.description.slice(0, 60)}" (${goal.targetGrade})`;
  }
}
