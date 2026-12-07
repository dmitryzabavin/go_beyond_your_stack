# Skill graph enrichment strategy

The starter `skills.json` is our starting point for gap analysis. On its own it is too thin to build a learning path from. This document describes how we enrich it, where the data comes from, and in which order we do the work.

Related decisions: D4 (enrichment as a separate layer with provenance), D6 (goal roles beyond developers), D7 (survey statistics), D8 (`requires` edges from an LLM with human review). See [`.worklog/README.md`](../.worklog/README.md).

## 1. What we start from

`data/skills.json` is a copy of the starter file and is never edited by hand or by scripts.

- Format: a flat JSON array of `{ id: number, name: string, parent_id: number | null }`.
- 100 nodes, 60 `parent_id` links, 40 roots (20 of them have no children), max depth 2.
- No dangling parents, but some parents appear later in the array than their children (MS 365 → Power Platform), so links are resolved after the whole array is read.

What is missing:

- **No prerequisite edges.** `parent_id` is a taxonomy ("belongs to"), not "learn first". Some links don't work as prerequisites at all: Kotlin → Android, Jest → JavaScript.
- **No goals.** Nothing maps a role ("back-end developer") or a stack to a set of skills.
- **No levels, no effort estimates, no descriptions.**
- **No synonyms.** External sources say "Go", "React", "Amazon Web Services (AWS)". The graph says "Golang", "React.js", "AWS".

## 2. Principle: an overlay with provenance

- The base graph stays as it is. Enrichment lives in `data/graph.enriched.json`, an overlay built by offline scripts.
- Every node attribute, edge and role profile records its `source`. Judges and users can tell a fact from the starter, from survey data or from an LLM apart.
- The app loads base + overlay. Without the overlay it still runs on the plain tree, with degraded gap analysis.
- LLM calls happen **only at build time**, are validated with zod, and are cached in `data/cache/llm/`. The cache is committed, so the build can be repeated without an API key and gives the same result.

## 3. Sources

| Source | What it gives us | License / access | Use |
|---|---|---|---|
| Stack Overflow Developer Survey 2025 ([CSV](https://github.com/StackExchange/Survey/raw/refs/heads/main/packages/archive/2025/results.csv), 49,191 respondents) | Technologies people in each role (`DevType`) work with, and which technologies are used together | ODbL 1.0 (contents DbCL 1.0) | **Primary**: role profiles, `related` edges |
| O\*NET Technology Skills | Technologies per occupation (US) | CC BY 4.0, download | Optional: cross-check role profiles |
| Wikidata | Synonyms, short descriptions, type of thing | CC0, SPARQL / API | Optional: descriptions |
| ESCO | EU taxonomy of occupations and skills | Free, large | Only if time is left. IT technologies are coarse there |
| roadmap.sh | Learning orders | License forbids reuse of content | Inspiration for us only, **not** data |
| Job postings (HN "Who is hiring", Kaggle) | Skill frequency in live demand | Scraping cost, mixed licenses | Extension, if time is left |
| DeepSeek (LLM) | Categories, synonyms, prerequisites, levels | Our own API key | Drafts that pass validation and human review |

Raw downloads go to `data/raw/` (git-ignored). Only aggregated results are committed. Survey-derived files (`data/curation/so-vocab.json`, `*.survey.json`, `data/graph.enriched.json`) are adapted databases: they keep the ODbL attribution in `sources` and in the README, and are shared under ODbL 1.0.

### Survey coverage (2025)

The 2025 survey has no `ToolsTech`/`MiscTech` columns. We use `Language`, `Database`, `Platform`, `Webframe`, `DevEnvs`, `SOTags` and `OfficeStackAsync` `…HaveWorkedWith` columns. About half of our 100 nodes appear there. Not covered at all: Git, Linux, GraphQL, test tools (Jest, Cypress, Playwright, Selenium, Postman), Pandas/NumPy, Flutter, React Native, Figma, Scrum/Agile, BI tools, and concepts such as REST API or Microservices. Role profiles are therefore partial; gaps are filled by `requires` edges and, at request time, by the LLM.

Stage 1 review (draft → `nodes.json`, 25 nodes changed): the LLM over-mapped tools to practices (Jira/Trello → Project Management, Miro → Design), so those were cleared; it under-mapped umbrella nodes, so NoSQL, Git, Linux, AWS, Google Cloud and others got the terms whose users certainly use them (MongoDB → NoSQL, GitHub → Git, APT → Linux, DynamoDB → AWS); wrong aliases (".NET Core" as an alias of ".NET") and categories (JWT, Node.js) were fixed. One invented term ("Figma", not in the 2025 survey) was rejected automatically. Result: 61/100 nodes have survey terms.

### Stage 2 method and results (D7)

- 32,292 of 49,191 respondents answered at least one technology question that maps to our nodes; the rest are ignored.
- **Role profile:** for each role, `support` = share of its respondents who use the skill, `lift` = support / share among all respondents. A skill is kept if `support ≥ 0.2 and lift ≥ 1.1`, or `support ≥ 0.5` (universal skills such as Git).
- **Bias of non-developer roles:** managers and analysts who answer a developer survey are coders more often than the real population, so for them the `support ≥ 0.5` shortcut is off (`specificOnly`). Otherwise a project manager "needs" HTML/CSS with lift < 1. Their survey profiles are small (n = 143–806) and are used as a cross-check next to O\*NET.
- **Related edges:** Jaccard ≥ 0.1 **and** pair lift ≥ 1.3, top 5 per node. Jaccard alone ranked "X — Git" first for every X just because Git is everywhere; the lift filter removes such pairs. Pairs linked by construction (a shared survey term, e.g. HTML–CSS) or by the taxonomy are excluded. Result: 204 edges over 59 nodes (e.g. RAG–LangChain lift 9.8, Laravel–Vue.js, Kotlin–Spring Boot).

### Stage 2b method and results

- **O\*NET 31.0** (`Software Skills.txt`, renamed from "Technology Skills" in 31.0). Only the per-occupation **In Demand** flag is used; the "Hot Technology" flag is market-wide and puts Photoshop into a systems analyst's profile. 22 distinct In Demand examples across 6 occupations are mapped by hand in `data/curation/onet-map.json`; unmatched ones (SAP, ServiceNow, Salesforce, R, SAS, Snowflake, Visio, Confluence, MS Project, EAI) are listed as `null` and reported, so a new example breaks the build instead of being dropped silently.
- **New nodes** (`data/curation/nodes.new.json`, ids from 100001, `origin: "curated"`): Requirements Engineering, Business Process Modeling → BPMN, UML, User Stories (under Agile), Product Management.
- **Core skills** (`data/curation/roles.core.json`, source `curated`): 2–7 practices per role that tool surveys cannot see, e.g. QA and Automation Testing for QA engineers, Requirements Engineering and UML for systems analysts. Drafted by the coding agent, reviewed by the author.
- **Merge** (`npm run enrich:roles` → `data/curation/roles.json`): weight = strongest claim — survey support (× 0.5 for manager/analyst roles), 0.6 for O\*NET In Demand, the curated weight for core skills; every skill lists all its sources. 17 roles; e.g. BI analyst: SQL, Power BI and Tableau are each confirmed by two sources.

### Stage 3 method and results (D8)

- DeepSeek sees the whole catalog (106 nodes) and proposes up to 3 **direct** prerequisites per skill with a confidence and a short rationale (8 batches, cached).
- Pipeline: 180 proposals → confidence ≥ 0.6 (−33) → manual overrides by skill name (`requires.overrides.json`: −22, +5) → break cycles by dropping the weakest edge (−2) → transitive reduction (−30) → **96 edges**. Full table with rationales: [reports/requires-review.md](reports/requires-review.md).
- Typical LLM mistakes caught in review: an umbrella "requiring" its members (Mobile → Android **and** iOS, NoSQL → MongoDB), "or" turned into "and" (Android → Java and Kotlin; Selenium → Java), wrong facts or direction (iOS → C#, Agile → Project Management), a too specific choice (Data Engineering → MySQL instead of SQL).
- Transitive reduction keeps paths short and readable: Next.js → JavaScript is dropped because Next.js → React.js → JavaScript already implies it.
- `npm run enrich:build` merges everything into `data/graph.enriched.json`: 106 nodes, 62 taxonomy + 96 requires + 204 related edges, 17 roles, 5 sources. The whole enrichment rebuilds **without an API key** from the committed cache, with identical output.

One survey term can map to several nodes (`HTML/CSS` → HTML, CSS), and names differ (`Go` → Golang). Stage 1 therefore records exact `surveyTerms` per node, separate from general `aliases`.

## 4. Enrichment layers

1. **Normalization.** Each node gets a `category` (`language | framework | library | database | cloud | devops-tool | tool | practice | domain`) and `aliases`. We use the aliases to match names from external sources to our IDs.
2. **Edge types.**
   - `taxonomy`: the original `parent_id`, unchanged.
   - `requires`: a hard prerequisite (`from` needs `to` first): TypeScript → JavaScript, Next.js → React.js. Must form a DAG.
   - `related`: a soft, weighted link from survey co-usage (Jaccard).
3. **Goal profiles.** Role → skills with weights. This is what gap analysis starts from. Roles cover developers **and** analyst/manager careers (D6):

   | Role | Primary source | Notes |
   |---|---|---|
   | Full-stack, back-end, front-end, mobile developer | SO survey `DevType` | large samples (1.4k–12k) |
   | DevOps engineer, cloud infrastructure engineer | SO survey | |
   | Data engineer, data scientist, AI/ML engineer | SO survey | |
   | QA / test engineer, software architect | SO survey | |
   | Engineering manager | SO survey | technology part only |
   | Project manager, product manager | SO survey + O\*NET | survey has no PM/Agile terms, O\*NET adds them |
   | Business analyst, BI analyst | O\*NET + SO "Data or business analyst" | survey has no Power BI / Tableau |
   | Systems analyst | O\*NET + new nodes | not in the survey at all |

   The survey only asks about technologies, so non-developer profiles from it are one-sided. O\*NET (technology skills per occupation) fills the tool side. The analyst core (requirements, process and system modelling) is not in the starter graph at all, so we add a few nodes (layer 5).
4. **Levels and effort.** Level descriptions 1–4 and an hour estimate per skill (LLM, cached, reviewed).
5. **New nodes (limited).** Only when a role profile needs a skill the graph lacks. Marked `origin: "survey" | "llm"`. Planned: Requirements Engineering, Business Process Modeling, BPMN, UML, User Stories, for the analyst roles.

## 5. Overlay schema

```ts
{
  version, generatedAt,
  sources: [{ id, name, url, license }],
  nodes:   [{ id, name, category, aliases: string[], origin: "base" | "survey" | "llm" }],
  edges:   [{ from, to, type: "taxonomy" | "requires" | "related", weight?, confidence?, source }],
  roles:   [{ id, name, source, skills: [{ skillId, weight }] }]
}
```

## 6. Pipeline

| Script | Input | Output (committed) |
|---|---|---|
| `npm run enrich:vocab` | SO survey CSV | `data/curation/so-vocab.json` (every survey term with counts) |
| `npm run enrich:aliases` | `skills.json`, `so-vocab.json`, LLM | `data/curation/nodes.draft.json` → reviewed into `data/curation/nodes.json` |
| `npm run enrich:survey` | SO survey CSV, `nodes.json` | `data/curation/roles.survey.json`, `data/curation/related.survey.json` |
| `npm run enrich:onet` | O\*NET Software Skills, `onet-map.json` | `data/curation/roles.onet.json` |
| `npm run enrich:roles` | survey + O\*NET + `roles.core.json` + `nodes.new.json` | `data/curation/roles.json` |
| `npm run enrich:requires` | `nodes.json`, LLM, `requires.overrides.json` | `data/curation/requires.json`, `docs/reports/requires-review.md` |
| `npm run enrich:build` | all of the above | `data/graph.enriched.json` (validated by schema) |

### Stage 4 method and results (D12)

- `npm run enrich:content`: DeepSeek drafts, per node, a summary, 2–4 links (official docs and specs preferred), one practical task per grade (junior / middle / senior), 3 open self-check questions and a 3-question multiple-choice quiz. 18 batches of 6 nodes, cached; zod checks the shape (3 questions, quiz answer index in range).
- **Every link is requested over HTTP** (HEAD, then GET; 8 s timeout). Results are stored in `data/curation/content.links.json`, so rebuilds are offline; `-- --check-links` re-checks. 320 links → 306 kept, 14 dropped (404 on guessed deep links, 403 from bot-blocking sites, timeouts); every node keeps at least one link. Report: [reports/content-review.md](reports/content-review.md).
- The model put the correct quiz answer second in 226 of 318 questions; the script moves it to a hash-chosen position (71/88/78/81 after the fix), deterministic across rebuilds.
- The content is merged into `graph.enriched.json` as `node.content`; the app serves it without quiz answers until the quiz is submitted.

Checks on every build: all IDs exist, every edge has a `source`, `requires` has no cycles. If a cycle appears, the edge with the lowest confidence is dropped and the drop is reported.

## 7. Stages

| # | Stage | Estimate | Status |
|---|---|---|---|
| 0 | Project skeleton, graph loader, overlay schema, LLM client with cache | 1 h | [x] |
| 1 | Categories and aliases (LLM draft + review, matched to survey vocabulary) | 1 h | [x] |
| 2 | SO survey: role profiles (developer + manager/analyst roles) and `related` edges | 2 h | [x] |
| 2b | O\*NET: analyst and manager role profiles; new analyst nodes | 1–1.5 h | [x] |
| 3 | `requires` edges + cycle check (LLM + review), including new nodes | 1–1.5 h | [x] |
| 4 | Learning content per node: summary, verified links, tasks per grade, questions, quiz (LLM, cached) | 1.5 h | [x] |

Stages 0–3 (with 2b) are the minimum. Stage 4 was re-scoped from "levels and hours" to learning content at the author's request (D12).
