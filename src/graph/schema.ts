import { z } from "zod";

/** One entry of the starter `skills.json`. */
export const BaseSkillSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  parent_id: z.number().int().positive().nullable(),
});
export const BaseSkillsSchema = z.array(BaseSkillSchema);
export type BaseSkill = z.infer<typeof BaseSkillSchema>;

export const CATEGORIES = [
  "language",
  "framework",
  "library",
  "database",
  "cloud",
  "devops-tool",
  "tool",
  "practice",
  "domain",
] as const;
export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;

export const NodeOriginSchema = z.enum(["base", "survey", "llm", "curated"]);

/** Ids of nodes we add start here, far from the starter's id range. */
export const NEW_NODE_ID_START = 100_001;

/** A node the starter graph lacks (`data/curation/nodes.new.json`). */
export const NewNodeSchema = z.object({
  id: z.number().int().min(NEW_NODE_ID_START),
  name: z.string().min(1),
  parent_id: z.number().int().positive().nullable(),
  category: CategorySchema,
  aliases: z.array(z.string().min(1)),
  source: z.string().min(1),
});
export const NewNodesSchema = z.array(NewNodeSchema);
export type NewNode = z.infer<typeof NewNodeSchema>;

export const ResourceKindSchema = z.enum(["docs", "tutorial", "spec", "course", "book"]);

export const ResourceSchema = z.object({
  title: z.string().min(1),
  url: z.url({ protocol: /^https$/ }),
  kind: ResourceKindSchema,
});
export type Resource = z.infer<typeof ResourceSchema>;

export const QuizItemSchema = z
  .object({
    question: z.string().min(1),
    options: z.array(z.string().min(1)).min(3).max(4),
    /** index into `options` */
    answer: z.number().int().min(0),
    why: z.string().min(1),
  })
  .refine((q) => q.answer < q.options.length, { message: "answer index out of range", path: ["answer"] });
export type QuizItem = z.infer<typeof QuizItemSchema>;

/** Learning material attached to a node (stage 4: LLM draft, links verified). */
export const NodeContentSchema = z.object({
  summary: z.string().min(1),
  /** only links that answered an HTTP check at build time */
  resources: z.array(ResourceSchema),
  /** one short practical task per grade */
  tasks: z.object({ junior: z.string().min(1), middle: z.string().min(1), senior: z.string().min(1) }),
  /** open self-check questions */
  questions: z.array(z.string().min(1)).length(3),
  /** optional multiple-choice self-check */
  quiz: z.array(QuizItemSchema).min(2).max(3),
});
export type NodeContent = z.infer<typeof NodeContentSchema>;

export const EnrichedNodeSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  category: CategorySchema,
  aliases: z.array(z.string().min(1)),
  origin: NodeOriginSchema,
  content: NodeContentSchema.optional(),
});
export type EnrichedNode = z.infer<typeof EnrichedNodeSchema>;

/** Reviewed per-node curation (`data/curation/nodes.json`). */
export const CuratedNodeSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  category: CategorySchema,
  aliases: z.array(z.string().min(1)),
  /** Exact Stack Overflow survey values that imply hands-on use of this skill. */
  surveyTerms: z.array(z.string().min(1)),
  source: z.string().min(1),
});
export const CuratedNodesSchema = z.array(CuratedNodeSchema);
export type CuratedNode = z.infer<typeof CuratedNodeSchema>;

export const EdgeTypeSchema = z.enum(["taxonomy", "requires", "related"]);
export type EdgeType = z.infer<typeof EdgeTypeSchema>;

/**
 * Directed edge. Semantics by type:
 * - taxonomy: `from` is a child of `to` (original parent_id)
 * - requires: `from` needs `to` learned first
 * - related:  undirected; stored once with from < to
 */
export const EdgeSchema = z.object({
  from: z.number().int().positive(),
  to: z.number().int().positive(),
  type: EdgeTypeSchema,
  weight: z.number().min(0).max(1).optional(),
  confidence: z.number().min(0).max(1).optional(),
  source: z.string().min(1),
});
export type Edge = z.infer<typeof EdgeSchema>;

export const RoleSkillSchema = z.object({
  skillId: z.number().int().positive(),
  /** 0..1, how strongly the role needs the skill (max over sources) */
  weight: z.number().min(0).max(1),
  sources: z.array(z.string().min(1)).min(1),
});
export type RoleSkill = z.infer<typeof RoleSkillSchema>;

export const RoleSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  /** other names people use for the role ("BA", "SRE"); `data/curation/roles.aliases.json` */
  aliases: z.array(z.string().min(1)).default([]),
  sources: z.array(z.string().min(1)).min(1),
  skills: z.array(RoleSkillSchema),
});
export type Role = z.infer<typeof RoleSchema>;

export const SourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  url: z.url().optional(),
  license: z.string().min(1),
  /** what this source contributed */
  provides: z.string().min(1),
});
export type Source = z.infer<typeof SourceSchema>;

export const EnrichedGraphSchema = z
  .object({
    version: z.literal(1),
    generatedAt: z.iso.datetime(),
    sources: z.array(SourceSchema),
    nodes: z.array(EnrichedNodeSchema),
    edges: z.array(EdgeSchema),
    roles: z.array(RoleSchema),
  })
  .superRefine((g, ctx) => {
    const ids = new Set(g.nodes.map((n) => n.id));
    const sourceIds = new Set(g.sources.map((s) => s.id));
    g.edges.forEach((e, i) => {
      for (const end of [e.from, e.to]) {
        if (!ids.has(end)) {
          ctx.addIssue({ code: "custom", path: ["edges", i], message: `unknown node ${end}` });
        }
      }
      if (!sourceIds.has(e.source)) {
        ctx.addIssue({ code: "custom", path: ["edges", i, "source"], message: `unknown source ${e.source}` });
      }
    });
    g.roles.forEach((r, i) =>
      r.skills.forEach((s, j) => {
        if (!ids.has(s.skillId)) {
          ctx.addIssue({ code: "custom", path: ["roles", i, "skills", j], message: `unknown node ${s.skillId}` });
        }
        for (const src of s.sources) {
          if (!sourceIds.has(src)) {
            ctx.addIssue({ code: "custom", path: ["roles", i, "skills", j], message: `unknown source ${src}` });
          }
        }
      }),
    );
  });
export type EnrichedGraph = z.infer<typeof EnrichedGraphSchema>;
