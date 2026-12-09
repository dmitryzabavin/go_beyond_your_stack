# Go beyond your stack

**Learning paths from a skill graph.** Describe where you are and where you want to go ("I'm a backend developer and want to move into systems analysis"). The service finds the skills you are missing, orders them into a path where prerequisites come first, and tracks your progress. It also shows what changes when your goal changes. An LLM agent helps on every step, and every feature keeps working without it.

**Stack:** TypeScript on Node.js (native type stripping, no build step for the server): Fastify + zod on the back end, React + Vite on the front end, Vitest for tests. LLM: DeepSeek through any OpenAI-compatible API.

![The app: profile, gaps, learning path, change history and an open step, with the AI switch set to Fallback](docs/img/app.png)

## Run it locally

Requirements: **Node.js 22.18 or newer** (it runs `.ts` files directly) and npm.

```bash
npm install
cp .env.example .env    # optional: put your LLM_API_KEY here; without a key every AI feature uses its fallback
npm run seed            # demo persona "Alex Rivera" (fictional); run it before starting the server
npm run build           # builds the web UI into web/dist
npm start               # http://localhost:3000
```

Development mode with hot reload, in two terminals: `npm run dev:api` (API on :3000) and `npm run dev:web` (UI on http://localhost:5173, proxies `/api`).

| Variable | Default | Meaning |
|---|---|---|
| `LLM_API_KEY` | — | API key of any OpenAI-compatible provider. Not set: AI features answer with fallbacks (`no_key`). |
| `LLM_BASE_URL` | `https://api.deepseek.com` | Provider endpoint (OpenAI, OpenRouter, a local Ollama, …). |
| `LLM_MODEL` | `deepseek-chat` | Model name. |
| `PORT`, `HOST` | `3000`, `127.0.0.1` | Where the server listens. |

Profiles are stored in `data/db.json` (git-ignored). The server keeps them in memory while it runs, so stop it before running `npm run seed`.

What every button does: [docs/user-guide.md](docs/user-guide.md).

## The five capabilities

| Capability | Where in the UI | How it works |
|---|---|---|
| **Skill profile** | 1 Profile | Skills with grades (none, junior, middle, senior, expert), years of experience, and a goal: a role, a stack or a project, each with a target grade. |
| **Gap analysis** | 2 Gaps | The goal's skills from the role profile, plus missing prerequisites pulled in along `requires` edges. Each gap shows current → required grade and *why* it is there (goal weight with its data sources on hover, "needed for X", "added by you"). Gaps can be removed and added. |
| **Learning path** | 3 Learning path | Gaps in topological order of the prerequisite graph, ties broken by importance. Each step opens learning material: a task for the target grade, verified links, self-check questions, and an optional quiz. |
| **Progress check** | 3 Learning path, 4 What changed | *Done* raises your grade and moves **Next** to the first step whose prerequisites are done. Any change of goal, skills or gaps replans the path. The diff is recorded (added, removed, kept done, reordered) and can be explained in plain words. Done steps are never lost; they are marked "no longer needed" if the new goal does not use them. |
| **Agent feature** | badges `AI` / `Fallback` everywhere | See below. |

## The agent feature, and what happens when the LLM fails

Three LLM features, each with a deterministic fallback built from the skill graph:

| Feature | With the LLM | Fallback |
|---|---|---|
| **Goal interpreter** (free text → goal) | Maps the text to a role, stack or project and to extra skills, using only ids from the graph; unknown ids are dropped. | Dictionary matching of role and skill names, aliases and survey terms from the graph. Text after "want / become / →" is the target; a role named before it is your *current* role. The explanation lists which words matched which nodes. |
| **Step coach** | A plan for the step tailored to your experience and the skills you already know, grounded in the node's learning content. | The node's content: task for your target grade, questions, verified links. |
| **Change explainer** | 2–3 sentences on what changed in the path and why, including the real next step. | A templated sentence from the diff. |

- Every answer is `{ data, source: "llm" }` or `{ data, source: "fallback", fallbackReason }`. Possible reasons are `timeout`, `http_error`, `invalid_output`, `disabled` and `no_key`. LLM output is validated with zod; failures are logged and never reach the user as errors.
- **The AI switch** in the header (`LLM / Fallback`, `PUT /api/agent/mode`) turns the LLM off at runtime, so you can see every feature work without it.
- Links shown to the user never come from the model at request time. They are part of the graph, and every one was checked over HTTP at build time.
- The core (gaps, path, progress) never depends on the LLM.

**Why the fallback is almost as good.** The enriched graph does the heavy lifting, and the LLM adds language on top:

- Aliases and survey terms let the dictionary interpreter recognise the same roles and skills the model would. Goals stated with explicit role or skill names give the same result in both modes.
- Role profiles, `requires` edges and the gap and path logic are the same in both modes.
- Every node has reviewed content: a task per grade, questions and verified links. The fallback coach therefore gives real learning material, not a template.

What the LLM adds: it understands free phrasing, tailors advice to the person's experience, and explains changes more smoothly.

## How it is built

```
src/
  graph/      schema (zod), loader, DAG utilities (topological sort, cycles, transitive reduction), survey statistics
  domain/     pure logic: grades, gap analysis, path, progress + replan diff, quiz scoring, term dictionary
  app/        ProfileService: use cases (validate → replan → record change → persist)
  storage/    ProfileRepository: JSON file (atomic writes) and in-memory
  llm/        OpenAI-compatible client: timeouts, retries, JSON mode, zod validation
  agent/      goal interpreter, coach, change explainer; AgentService with labelled fallbacks
  server/     Fastify app factory + routes (zod type provider)
web/src/      React UI; API types imported from src/ with `import type`
scripts/      offline graph enrichment (npm run enrich:*) and the seed
tests/        Vitest: domain, DAG, statistics, storage, agent (fake and failing LLMs), API via app.inject()
```

`npm run typecheck` checks the server and the UI. `npm test` runs 74 tests. No network or API key is needed.

### The skill graph

The starter `data/skills.json` (100 skills, parent links only) is never edited. An offline pipeline builds `data/graph.enriched.json` as an overlay where every node, edge and role skill records its source:

- 106 nodes, including 6 new analyst/product nodes (Requirements Engineering, BPMN, UML, …);
- 96 prerequisite (`requires`) edges: LLM proposals, a confidence filter, human review, cycle breaking and transitive reduction;
- 204 `related` edges from co-usage statistics;
- 17 role profiles: developers from the Stack Overflow survey; analysts and managers from O\*NET, with the survey as a cross-check;
- learning content for every node, with 306 verified links.

LLM responses are cached in `data/cache/llm/`, so the whole enrichment rebuilds without an API key. Details are in [docs/graph-enrichment.md](docs/graph-enrichment.md). Review reports: [requires](docs/reports/requires-review.md), [content and links](docs/reports/content-review.md).

### Main API routes

| Route | Purpose |
|---|---|
| `GET /api/skills`, `GET /api/roles`, `GET /api/skills/:id/content` | Graph data and learning content (quiz without answers) |
| `GET/POST /api/profiles`, `GET/PUT/DELETE /api/profiles/:id` | Profiles; every response is a full view: profile, gaps, next step, the change just made |
| `POST /api/profiles/:id/goal` | Apply a goal plus extra skills |
| `PUT /api/profiles/:id/gap-overrides` | Add / remove gaps |
| `PATCH /api/profiles/:id/path/steps/:skillId` | Step status (`todo`, `in_progress`, `done`) |
| `POST /api/profiles/:id/path/steps/:skillId/quiz` | Optional self-check, score stored on the step |
| `POST /api/agent/interpret-goal`, `GET …/steps/:skillId/coach`, `POST …/history/:changeId/explain` | Agent features |
| `GET /api/agent/status`, `PUT /api/agent/mode` | LLM status and the LLM / Fallback switch |

## Decisions, agent files, demo

- Decision log: [.worklog/README.md](.worklog/README.md). Commits carry `Decision: Dn` trailers (`git log --grep "Decision: D11"`).
- Agent files: [CLAUDE.md](CLAUDE.md) (rules the agent follows) and [agent-logs/](agent-logs/) (sanitized Claude Code session transcript and the agent's memory notes).
- User guide (every control explained): [docs/user-guide.md](docs/user-guide.md).
- Demo script and talking points: [docs/demo-notes.md](docs/demo-notes.md).

## Data sources and licenses

- **Proxify hackathon starter skill graph** (`data/skills.json`), provided by the challenge organisers.
- **Stack Overflow Developer Survey 2025**, https://survey.stackoverflow.co/, licensed under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/) (contents: DbCL 1.0). The role profiles and related-skill statistics derived from it (`data/curation/roles.survey.json`, `data/curation/related.survey.json`, and the matching parts of `data/graph.enriched.json`) are made available under the ODbL 1.0. The raw survey file is not redistributed.
- **O\*NET 31.0 Database** (Software Skills), by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA), https://www.onetcenter.org/database.html. Used under the [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) license. O\*NET® is a trademark of USDOL/ETA. The author has modified all or some of this information. USDOL/ETA has not approved, endorsed, or tested these modifications.
- **DeepSeek** (`deepseek-chat`): drafts of categories, aliases, prerequisite edges and learning content. All were validated, and some were reviewed by hand (see the reports).
