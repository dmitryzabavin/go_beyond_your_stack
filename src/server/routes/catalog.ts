import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import type { AgentService } from "../../agent/agent-service.ts";
import type { SkillGraph } from "../../domain/skill-graph.ts";

/** Read-only graph data for the UI: skills, roles, health. */
export const catalogRoutes: FastifyPluginAsyncZod<{ graph: SkillGraph; agent: AgentService }> = async (
  app,
  { graph, agent },
) => {
  app.get("/health", async () => ({ status: "ok", llm: agent.status() }));

  app.get("/skills", async () =>
    graph.nodes.map((n) => ({
      ...n,
      prerequisites: graph.directPrerequisites(n.id),
      related: graph.related(n.id).slice(0, 5),
    })),
  );

  app.get("/roles", async () =>
    graph.roles.map((r) => ({ id: r.id, name: r.name, sources: r.sources, skills: r.skills })),
  );
};
