import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { NotFoundError } from "../../app/errors.ts";
import { quizQuestions } from "../../domain/quiz.ts";
import type { AgentService } from "../../agent/agent-service.ts";
import type { SkillGraph } from "../../domain/skill-graph.ts";

/** Read-only graph data for the UI: skills, roles, health. */
export const catalogRoutes: FastifyPluginAsyncZod<{ graph: SkillGraph; agent: AgentService }> = async (
  app,
  { graph, agent },
) => {
  app.get("/health", async () => ({ status: "ok", llm: agent.status() }));

  app.get("/skills", async () =>
    graph.nodes.map(({ content, ...n }) => ({
      ...n,
      hasContent: content !== undefined,
      prerequisites: graph.directPrerequisites(n.id),
      related: graph.related(n.id).slice(0, 5),
    })),
  );

  // learning material of one skill; quiz answers are revealed only when a quiz is submitted
  app.get("/skills/:id/content", { schema: { params: z.object({ id: z.coerce.number().int().positive() }) } }, async (req) => {
    const content = graph.has(req.params.id) ? graph.node(req.params.id).content : undefined;
    if (!content) throw new NotFoundError(`no content for skill ${req.params.id}`);
    return { ...content, quiz: quizQuestions(content) };
  });

  app.get("/roles", async () =>
    graph.roles.map((r) => ({ id: r.id, name: r.name, sources: r.sources, skills: r.skills })),
  );
};
