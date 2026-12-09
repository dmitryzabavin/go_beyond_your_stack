import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { LLM_MODES, type AgentService } from "../../agent/agent-service.ts";
import { NotFoundError } from "../../app/errors.ts";
import type { ProfileService } from "../../app/profile-service.ts";
import { StepNotFoundError } from "../../domain/progress.ts";

const IdParams = z.object({ id: z.string().min(1) });

/** LLM-backed features. Responses always succeed; `source` says llm or fallback. */
export const agentRoutes: FastifyPluginAsyncZod<{
  agent: AgentService;
  profiles: ProfileService;
}> = async (app, { agent, profiles }) => {
  app.post(
    "/agent/interpret-goal",
    { schema: { body: z.object({ text: z.string().trim().min(3).max(500) }) } },
    async (req) => agent.interpretGoal(req.body.text),
  );

  app.get(
    "/profiles/:id/path/steps/:skillId/coach",
    {
      schema: {
        params: IdParams.extend({ skillId: z.coerce.number().int().positive() }),
        // ?fresh=true: "Ask again", bypass the cached LLM note
        querystring: z.object({ fresh: z.stringbool().default(false) }),
      },
    },
    async (req) => {
      const profile = await profiles.get(req.params.id);
      const step = profile.path?.steps.find((s) => s.skillId === req.params.skillId);
      if (!step) throw new StepNotFoundError(`skill ${req.params.skillId} is not a step of the path`);
      return agent.coach(profile, step, { fresh: req.query.fresh });
    },
  );

  app.post(
    "/profiles/:id/history/:changeId/explain",
    { schema: { params: IdParams.extend({ changeId: z.string().min(1) }) } },
    async (req) => {
      const profile = await profiles.get(req.params.id);
      const change = profile.history.find((c) => c.id === req.params.changeId);
      if (!change) throw new NotFoundError(`change ${req.params.changeId} not found`);
      const result = await agent.explainChange(profile, change);
      await profiles.attachExplanation(profile.id, change.id, { text: result.data, source: result.source });
      return result;
    },
  );

  app.get("/agent/status", async () => agent.status());

  // the LLM / Fallback switch: in "fallback" every feature answers from the graph without calling the model
  app.put("/agent/mode", { schema: { body: z.object({ mode: z.enum(LLM_MODES) }) } }, async (req) =>
    agent.setMode(req.body.mode),
  );
};
