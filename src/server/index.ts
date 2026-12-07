/** Starts the API (and the built UI) on http://localhost:3000. */
import { fileURLToPath } from "node:url";
import { AgentService } from "../agent/agent-service.ts";
import { ProfileService } from "../app/profile-service.ts";
import { SkillGraph } from "../domain/skill-graph.ts";
import { loadEnrichedGraph } from "../graph/load.ts";
import { createLlmClient, loadDotEnv } from "../llm/client.ts";
import { JsonFileProfileRepository } from "../storage/profile-repository.ts";
import { buildApp } from "./app.ts";

loadDotEnv();
const root = new URL("../../", import.meta.url);

const enriched = await loadEnrichedGraph();
if (!enriched) throw new Error("data/graph.enriched.json is missing; run `npm run enrich:build`");
const graph = new SkillGraph(enriched);

const repo = new JsonFileProfileRepository(fileURLToPath(new URL("data/db.json", root)));
const app = await buildApp({
  graph,
  profiles: new ProfileService(graph, repo),
  agent: new AgentService(graph, createLlmClient(), (msg) => app.log.warn(msg)),
  demoControls: process.env.DEMO_CONTROLS !== "0",
  webRoot: fileURLToPath(new URL("web/dist", root)),
  logger: true,
});

const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: process.env.HOST ?? "127.0.0.1" });
