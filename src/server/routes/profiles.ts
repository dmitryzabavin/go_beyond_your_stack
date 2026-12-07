import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { ProfileService } from "../../app/profile-service.ts";
import { GapOverridesSchema, GoalChangeSchema, ProfileInputSchema, StepStatusSchema } from "../../domain/profile.ts";

const IdParams = z.object({ id: z.string().min(1) });
const StepParams = IdParams.extend({ skillId: z.coerce.number().int().positive() });

/** Profile, gap analysis, learning path and progress. */
export const profileRoutes: FastifyPluginAsyncZod<{ profiles: ProfileService }> = async (app, { profiles }) => {
  app.get("/profiles", async () =>
    (await profiles.list()).map((p) => ({ id: p.id, name: p.name, goal: p.goal })),
  );

  app.post("/profiles", { schema: { body: ProfileInputSchema } }, async (req, reply) =>
    reply.code(201).send(await profiles.create(req.body)),
  );

  app.get("/profiles/:id", { schema: { params: IdParams } }, async (req) => profiles.view(req.params.id));

  app.put("/profiles/:id", { schema: { params: IdParams, body: ProfileInputSchema } }, async (req) =>
    profiles.update(req.params.id, req.body),
  );

  app.delete("/profiles/:id", { schema: { params: IdParams } }, async (req, reply) => {
    await profiles.delete(req.params.id);
    return reply.code(204).send();
  });

  app.put("/profiles/:id/gap-overrides", { schema: { params: IdParams, body: GapOverridesSchema } }, async (req) =>
    profiles.setGapOverrides(req.params.id, req.body),
  );

  app.post("/profiles/:id/goal", { schema: { params: IdParams, body: GoalChangeSchema } }, async (req) =>
    profiles.setGoal(req.params.id, req.body),
  );

  app.post("/profiles/:id/path", { schema: { params: IdParams } }, async (req) => profiles.rebuildPath(req.params.id));

  app.post(
    "/profiles/:id/path/steps/:skillId/quiz",
    { schema: { params: StepParams, body: z.object({ answers: z.array(z.number().int().min(0).nullable()).max(10) }) } },
    async (req) => profiles.submitQuiz(req.params.id, req.params.skillId, req.body.answers),
  );

  app.patch(
    "/profiles/:id/path/steps/:skillId",
    { schema: { params: StepParams, body: z.object({ status: StepStatusSchema }) } },
    async (req) => profiles.setStepStatus(req.params.id, req.params.skillId, req.body.status),
  );
};
