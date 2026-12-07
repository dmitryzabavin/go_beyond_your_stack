/** Profile, goal, learning path and change history. zod schemas are the single source of types. */
import { z } from "zod";
import { GradeSchema } from "./grades.ts";

const SkillId = z.number().int().positive();

export const ProfileSkillSchema = z.object({
  skillId: SkillId,
  grade: GradeSchema,
  years: z.number().min(0).max(60).optional(),
});
export type ProfileSkill = z.infer<typeof ProfileSkillSchema>;

/** A goal is a role, a new stack, or a project; each with the grade to reach. */
export const GoalSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("role"), roleId: z.string().min(1), targetGrade: GradeSchema }),
  z.object({
    kind: z.literal("stack"),
    label: z.string().min(1),
    skillIds: z.array(SkillId).min(1),
    targetGrade: GradeSchema,
  }),
  z.object({
    kind: z.literal("project"),
    description: z.string().min(1),
    skillIds: z.array(SkillId).min(1),
    targetGrade: GradeSchema,
  }),
]);
export type Goal = z.infer<typeof GoalSchema>;

export const GapOverridesSchema = z.object({
  add: z.array(SkillId),
  remove: z.array(SkillId),
});
export type GapOverrides = z.infer<typeof GapOverridesSchema>;

/** Why a skill is part of the gap / path. */
export const GapReasonSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("goal"), weight: z.number().min(0).max(1), sources: z.array(z.string()) }),
  z.object({ kind: z.literal("prerequisite"), of: SkillId }),
  z.object({ kind: z.literal("manual") }),
]);
export type GapReason = z.infer<typeof GapReasonSchema>;

export const StepStatusSchema = z.enum(["todo", "in_progress", "done"]);
export type StepStatus = z.infer<typeof StepStatusSchema>;

export const StepSchema = z.object({
  skillId: SkillId,
  targetGrade: GradeSchema,
  status: StepStatusSchema,
  reasons: z.array(GapReasonSchema),
  /** prerequisites of this step that are themselves steps of the path */
  prerequisites: z.array(SkillId),
  /** done earlier, but no longer needed for the current goal */
  obsolete: z.boolean().optional(),
  /** last optional self-check quiz result */
  quiz: z.object({ score: z.number().int().min(0), total: z.number().int().positive(), at: z.iso.datetime() }).optional(),
});
export type Step = z.infer<typeof StepSchema>;

export const LearningPathSchema = z.object({
  builtAt: z.iso.datetime(),
  steps: z.array(StepSchema),
});
export type LearningPath = z.infer<typeof LearningPathSchema>;

export const AgentSourceSchema = z.enum(["llm", "fallback"]);

export const PathChangeSchema = z.object({
  id: z.string().min(1),
  at: z.iso.datetime(),
  /** what triggered the replan, e.g. "goal changed" */
  cause: z.string().min(1),
  added: z.array(SkillId),
  removed: z.array(SkillId),
  /** steps already done that stay in the path (progress is never lost) */
  keptDone: z.array(SkillId),
  reordered: z.boolean(),
  explanation: z.object({ text: z.string(), source: AgentSourceSchema }).optional(),
});
export type PathChange = z.infer<typeof PathChangeSchema>;

export const ProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(100),
  experienceYears: z.number().min(0).max(60),
  skills: z.array(ProfileSkillSchema),
  goal: GoalSchema.nullable(),
  gapOverrides: GapOverridesSchema,
  path: LearningPathSchema.nullable(),
  history: z.array(PathChangeSchema),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** Fields a client may set directly; the rest is derived by the service. */
export const ProfileInputSchema = ProfileSchema.pick({
  name: true,
  experienceYears: true,
  skills: true,
  goal: true,
});
export type ProfileInput = z.infer<typeof ProfileInputSchema>;

/** A goal as the interpreter proposes it: the goal plus extra skills to learn. */
export const GoalChangeSchema = z.object({
  goal: GoalSchema,
  extraSkillIds: z.array(z.number().int().positive()).default([]),
});
export type GoalChange = z.infer<typeof GoalChangeSchema>;
