/**
 * Fastify application factory. Dependencies are injected so tests can run
 * the whole HTTP layer in memory with `app.inject()`.
 */
import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { DomainValidationError, NotFoundError } from "../app/errors.ts";
import type { ProfileService } from "../app/profile-service.ts";
import type { SkillGraph } from "../domain/skill-graph.ts";
import { StepNotFoundError } from "../domain/progress.ts";
import type { AgentService } from "../agent/agent-service.ts";
import { agentRoutes } from "./routes/agent.ts";
import { catalogRoutes } from "./routes/catalog.ts";
import { profileRoutes } from "./routes/profiles.ts";

export interface AppDeps {
  graph: SkillGraph;
  profiles: ProfileService;
  agent: AgentService;
  /** expose the "simulate LLM outage" switch (demo only) */
  demoControls?: boolean;
  /** directory with the built web UI, served at / when present */
  webRoot?: string;
  logger?: boolean;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: deps.logger ?? false }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((err, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send({ error: "invalid request", details: err.validation });
    }
    if (err instanceof NotFoundError || err instanceof StepNotFoundError) {
      return reply.code(404).send({ error: err.message });
    }
    if (err instanceof DomainValidationError) {
      return reply.code(422).send({ error: err.message });
    }
    request.log.error(err);
    return reply.code(500).send({ error: "internal error" });
  });

  await app.register(catalogRoutes, { prefix: "/api", graph: deps.graph, agent: deps.agent });
  await app.register(profileRoutes, { prefix: "/api", profiles: deps.profiles });
  await app.register(agentRoutes, {
    prefix: "/api",
    agent: deps.agent,
    profiles: deps.profiles,
    demoControls: deps.demoControls ?? false,
  });

  if (deps.webRoot && existsSync(deps.webRoot)) {
    await app.register(fastifyStatic, { root: deps.webRoot });
    // single-page app: unknown non-API GETs get index.html
    app.setNotFoundHandler((request, reply) =>
      request.method === "GET" && !request.url.startsWith("/api/")
        ? reply.sendFile("index.html")
        : reply.code(404).send({ error: "not found" }),
    );
  }

  return app;
}
