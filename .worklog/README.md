# Work log

Record the decisions that shaped your solution, and why you made them. Pick real choices you had to weigh, not every small step. Judges and reviewers read this alongside your code, demo and agent files.

Each decision has an ID (D1, D2, …), is logged in the same commit as its first code or earlier, and every commit that carries it ends with a `Decision: Dn` trailer. Check with:

```
git log --grep="Decision: D4" --oneline
git log --oneline -- .worklog/README.md
```

## About your build

| | |
|---|---|
| Stack you built in | TypeScript (Node.js) |
| Interface (API, CLI, UI, other) | Web UI (React + Vite) over a REST API (Fastify) |
| Coding agent(s) and model(s) | Claude Code, Claude Opus 5.5 |
| LLM used in the agent feature | DeepSeek (`deepseek-chat`, OpenAI-compatible API) |
| Extensions built, if any | LLM ⇄ Fallback switch in the UI; learning content per step (verified links, tasks per grade, questions) and an optional quiz; data provenance per role skill (survey, O\*NET, curated); free-text goals with extra skills |

## Decisions

### D1. A small web UI over a REST API

- **When:** day 4
- **Area:** interface, architecture
- **Context:** all five capabilities must be visible in a 3-minute screen recording.
- **Options considered:** CLI only; REST API only (demo with curl/Postman); web UI over an API.
- **Choice:** Fastify REST API + single-page React UI built with Vite and served by Fastify.
- **Why:** a UI shows profile, gaps, path and progress at a glance in the video. Keeping the API separate keeps domain logic testable without the UI. Trade-off: more code to write in the time we have.
- **Agent's role:** I asked for a simple UI; the agent proposed Fastify (typed, built-in static serving) and React/Vite.
- **Commits:** `1610ebf`, `b371c3a`
- **Looking back:** —

### D2. DeepSeek as the LLM, always with a deterministic fallback

- **When:** day 4
- **Area:** agent feature
- **Context:** judges score how the agent feature works, including when an LLM call fails.
- **Options considered:** LLM-only features; DeepSeek with fallback; another provider.
- **Choice:** DeepSeek by default, through the `openai` SDK pointed at any OpenAI-compatible provider via `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` (provider-neutral names were my call, so switching LLMs needs no code change). Every LLM output is validated with zod. Every LLM feature has a non-LLM fallback, and responses say whether they came from `llm` or `fallback`.
- **Why:** I already have a DeepSeek key. The OpenAI SDK gives typed calls, timeouts and retries. Validation + fallback make a failed or malformed call a visible, handled case, not a crash.
- **Agent's role:** I chose the provider; the agent proposed the validation/fallback contract and the build-time response cache.
- **Commits:** `d764925`, `1437f77`, `1610ebf`
- **Looking back:** —

### D3. JSON file storage behind a repository interface

- **When:** day 4
- **Area:** data
- **Context:** user profiles, goals and progress must persist between runs.
- **Options considered:** SQLite; PostgreSQL; a JSON file.
- **Choice:** one JSON file (`data/db.json`, git-ignored), written atomically (temp file + rename), accessed only through a `Repository` interface.
- **Why:** nothing to install, easy to inspect and reuse in other contexts. The interface lets us swap storage later. Trade-off: no concurrent writers, fine for a local single-user service.
- **Agent's role:** I chose JSON; the agent added atomic writes and the interface.
- **Commits:** `bf8f9bd`
- **Looking back:** —

### D4. Enrich the skill graph as a separate layer with provenance

- **When:** day 4
- **Area:** data
- **Context:** the starter `skills.json` is a taxonomy (100 nodes, 60 parent links, depth 2) with no prerequisites, no role profiles, no levels. Too thin for gap analysis and ordering a path.
- **Options considered:** edit `skills.json` directly; ask an LLM at request time; build an overlay offline from open data + LLM.
- **Choice:** keep `skills.json` untouched; offline scripts build `data/graph.enriched.json` where every edge and profile has a `source`. Main open source: Stack Overflow Developer Survey (ODbL) for role profiles and related skills. LLM drafts categories, aliases and prerequisites, which we review. Strategy: [docs/graph-enrichment.md](../docs/graph-enrichment.md).
- **Why:** real usage data instead of guesses for roles; reproducible build; judges can see what came from where. roadmap.sh was rejected as a data source because its license forbids reuse. Trade-off: extra pipeline code and a review step.
- **Agent's role:** I asked for an enrichment strategy using open job/knowledge data; the agent compared sources and licenses and proposed the overlay design; I approved it.
- **Commits:** `40222aa`, `f9210c6`, `1437f77`, `2badc96`
- **Looking back:** —

### D5. Run TypeScript natively on Node, no build step

- **When:** day 4
- **Area:** tooling
- **Context:** scripts and the server need to run TypeScript.
- **Options considered:** compile with `tsc` to `dist/`; run with `tsx`; Node's native type stripping (Node 22.18+, we have 26 LTS).
- **Choice:** `node file.ts` directly; `tsc` only type-checks (`noEmit`, `erasableSyntaxOnly`, `allowImportingTsExtensions`).
- **Why:** one fewer dependency and no build output for the backend; it is the current idiomatic Node setup. Trade-off: no `enum`, parameter properties or namespaces; imports use `.ts` extensions.
- **Agent's role:** the agent noticed the installed Node version supports this and proposed dropping `tsx` from the plan.
- **Commits:** `9946378`
- **Looking back:** —

### D6. Goal roles include analysts and managers, not only developers

- **When:** day 4
- **Area:** data, product scope
- **Context:** the goal can be "a role, a project or a new stack". The first plan had only developer roles from the SO survey. The survey has no systems analyst, and its analyst/manager answers cover only technologies (no Agile, Power BI, Tableau).
- **Options considered:** developer roles only; add analyst/manager roles from the survey only; add them with O\*NET as the main source plus a few new analyst nodes.
- **Choice:** the third: systems analyst, business analyst, BI analyst, project manager, product manager and engineering manager, with O\*NET technology skills per occupation, SO survey as a cross-check, and new nodes (Requirements Engineering, BPMN, UML, …) marked `origin: "llm"`.
- **Why:** career switches into analysis or management are a common real goal and make a stronger demo than another stack switch. Trade-off: about 1–1.5 h more on data and a second source to normalize.
- **Agent's role:** I asked whether analyst and manager roles are covered; the agent checked the survey and graph, showed the gaps and proposed O\*NET + new nodes; I chose to include all of these roles.
- **Commits:** `571700b`, `dd89a60`, `58eff03`
- **Looking back:** —

### D7. Survey statistics: support + lift for roles, Jaccard + lift for related skills

- **When:** day 4
- **Area:** data
- **Context:** turning 49k survey answers into role profiles and "related skill" edges. First run: every role got Git/HTML/JavaScript, and the top related pairs were "X — Git".
- **Options considered:** raw share per role; share + lift; Jaccard only for co-usage; Jaccard + lift; PMI.
- **Choice:** role profile = support ≥ 0.2 and lift ≥ 1.1, or support ≥ 0.5 for universal skills; that shortcut is off for manager/analyst roles (respondent bias). Related = Jaccard ≥ 0.1 and pair lift ≥ 1.3, top 5 per node. Pure functions in `src/graph/survey-stats.ts`, unit-tested.
- **Why:** lift separates "typical for this role" from "typical for everyone". Keeping the support ≥ 0.5 shortcut keeps Git in developer profiles, where it belongs. Trade-off: thresholds are hand-picked after looking at the output, and small roles (n ≈ 150–250) are noisy.
- **Agent's role:** the agent ran the first version, spotted both problems in its own output and proposed the fixes; I asked for analyst/manager roles to be covered, which exposed the bias.
- **Commits:** `dd89a60`
- **Looking back:** —

### D8. Prerequisite edges: LLM proposals, confidence filter, human review, DAG checks

- **When:** day 4
- **Area:** data, agent use
- **Context:** learning paths need "learn X before Y" edges; the starter graph has none, and parent links are not prerequisites (Kotlin → Android).
- **Options considered:** derive from parent links; write all by hand; ask the LLM per skill and accept; LLM proposals + filter + review + automatic graph checks.
- **Choice:** the last one. DeepSeek proposes direct prerequisites with confidence; we keep ≥ 0.6, apply a reviewed overrides file (by skill name), break cycles by dropping the weakest edge, and remove transitive shortcuts. A review report lists every kept and dropped edge with its rationale.
- **Why:** 106 skills are too many to write by hand in the time left, but LLM output had systematic mistakes (umbrella → members, "or" as "and", wrong facts). Review caught 22 bad edges out of 147. Graph checks make the result safe to topologically sort. Trade-off: the review reflects one person's judgment.
- **Agent's role:** the agent wrote the pipeline, ran it, and proposed the review fixes with reasons; I approved them. The agent also added transitive reduction after seeing redundant edges.
- **Commits:** `2badc96`
- **Looking back:** —

### D9. Grades, gap rules and path ordering

- **When:** day 4
- **Area:** domain
- **Context:** the five capabilities need a precise meaning for "level", "missing skill", "path" and "progress", and they must stay explainable on screen.
- **Options considered:** numeric 1–5 levels vs. industry grades; gap = any missing goal skill vs. weighted required grades; path order by weight only vs. prerequisites first.
- **Choice:** grades none/junior/middle/senior/expert (my call: they are what people already use). Required grade comes from how central a skill is (weight ≥ 0.8 → goal grade, ≥ 0.5 → one lower, else junior); role skills below 0.3 are left out. Missing prerequisites are pulled in via `requires` until a known skill is reached. The path is a topological order of the gaps, ties broken by weight then name. Marking a step done raises the profile grade; replanning keeps done steps (flagged obsolete if no longer needed) and records a diff in the history. All domain code is pure and unit-tested.
- **Why:** every gap and step carries its reasons (goal weight with sources, prerequisite of X, manual), so the UI can show *why*. Progress is never lost when the goal changes. Trade-off: weight thresholds are a judgment call.
- **Agent's role:** I picked the grade scale; the agent designed the rules and tests. Tests caught two bugs in its first version (a known prerequisite marked obsolete; a removed skill's prerequisites still pulled in).
- **Commits:** `d6ef47d`
- **Looking back:** —

### D10. Agent contract: every LLM feature has a labelled fallback and a demo outage switch

- **When:** day 4
- **Area:** agent feature
- **Context:** three LLM features (goal interpreter, step coach, replan explainer); judges score how they behave when an LLM call fails.
- **Options considered:** surface LLM errors to the user; retry until success; per-feature fallbacks with a shared result type.
- **Choice:** one shared `LlmClient` (OpenAI-compatible, zod-validated JSON, failures mapped to `timeout | http_error | invalid_output | disabled | no_key`) and an `AgentService` whose every method returns `AgentResult<T> = { data, source: "llm" } | { data, source: "fallback", fallbackReason }`. Fallbacks are deterministic and built from the graph: keyword/alias matching for goals, a template plan for steps, a templated diff for changes. LLM answers are constrained to known ids; unknown ids are dropped and counted. A demo switch (`PUT /api/agent/mode`) simulates an outage without restarting. The build scripts reuse the same client with a file cache.
- **Why:** the user always gets an answer and can see which kind; failures are logged, never thrown. Trade-off: fallbacks are less specific, by design.
- **Agent's role:** the agent designed the contract and tests (fake and timing-out LLMs). In a live check the explainer invented the "next step", so the agent added the real next step to the prompt.
- **Commits:** `1610ebf`
- **Looking back:** —

### D11. LLM / Fallback switch and a dictionary-based goal fallback

- **When:** day 4
- **Area:** agent feature
- **Context:** I asked for an explicit LLM ⇄ Fallback switch and a fallback that reads the goal text against the graph's own vocabulary. The first fallback only scored role-name tokens: it lost skills named next to a role and could not tell "I am a backend dev" from "I want to be one".
- **Options considered:** keep token scoring; fuzzy search; a phrase dictionary built from the graph.
- **Choice:** one dictionary of role names/aliases (`roles.aliases.json`) and skill names/aliases/survey terms; longest match wins, word boundaries respected, everyday words ("Go", "Next") only in their exact spelling. Text after a cue ("want", "become", "→") is the target: a role named only before it is the current role. Skills mentioned with the target role become `extraSkillIds`, applied as manual gap items with the goal in one change (`POST /profiles/:id/goal`). The demo outage switch became a permanent user switch, `PUT /api/agent/mode {llm|fallback}`.
- **Why:** without the LLM the user still gets a goal that names exactly what they typed, and the explanation lists which words matched which nodes. Trade-off: a cue-word heuristic misreads unusual phrasing ("Systems analyst is what I want").
- **Agent's role:** I proposed the dictionary approach and the switch; the agent designed the matching rules and the current-vs-target split and tested them on the real graph.
- **Commits:** `c89fcda`
- **Looking back:** —

### D12. Learning content on graph nodes: LLM draft, verified links, optional quiz

- **When:** day 4
- **Area:** data, agent feature
- **Context:** I asked to attach links, short tasks, questions and tests to graph nodes. The coach fallback was a generic template, and the LLM coach was told not to give links because models invent them.
- **Options considered:** write content by hand (106 nodes, no time); generate live per request; LLM draft at build time with automatic link checks; quiz as a gate vs. as an optional self-check.
- **Choice:** build-time stage 4 (`npm run enrich:content`): DeepSeek drafts summary, 2–4 links, a task per grade, 3 questions, a 3-question quiz; zod validates; every link is fetched and dead ones dropped (306 kept, 14 dropped). Content lives in the graph; the coach fallback is built from it, and the LLM coach gets it as grounding while links come only from the graph. The quiz is an optional self-check (my call): the score is stored on the step and never blocks "done"; answers stay on the server until submitted.
- **Why:** the fallback becomes useful on its own, and no link shown to the user is invented or dead (as of the check date). Trade-off: content is LLM-written and spot-reviewed only on the demo path; links can rot after the check.
- **Agent's role:** I proposed per-node content and chose the quiz and drafting options; the agent built the pipeline and link checker, and noticed the quiz answer bias (71% in position 2) and fixed it.
- **Commits:** `c67cb50`
- **Looking back:** —

## Anything else

Optional: known limitations, shortcuts you took because of the five-day window, or what you'd build next.
