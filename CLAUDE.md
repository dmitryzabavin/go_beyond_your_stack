# Project rules for coding agents

Hackathon entry "Go beyond your stack": a service that builds learning paths from a skill graph.
Stack: **TypeScript on Node.js 22.18+**, ESM, strict mode. Node runs `.ts` natively (type stripping), so only erasable syntax: no `enum`, no parameter properties, no namespaces. `tsc` is used for type checking only. Deadline: Wed 9 Dec 2026, 09:00 CET.

## Must-follow rules
- **No secrets** in the repo, logs or stored data. The LLM is configured only via `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` (`.env`, git-ignored); any OpenAI-compatible provider, DeepSeek by default.
- **Decision log**: `.worklog/README.md`. Every real decision gets an ID (D1, D2, …), is logged in the same commit as its first code (or earlier), and every commit carrying it ends with a trailer line `Decision: Dn`. Keep the log under 200 lines.
- **Git history**: never squash, rebase, amend pushed commits or force-push.
- `data/skills.json` is the starter graph: never edit it. Enrichment goes into the overlay (see `docs/graph-enrichment.md`).
- LLM calls must validate output with zod and have a deterministic fallback. Build-time LLM calls go through `scripts/lib/llm.ts` (cached in `data/cache/llm/`).

## Layout
- `src/graph/` — graph schema, loader, DAG utilities, pure statistics.
- `scripts/enrich/` — offline enrichment steps (`npm run enrich:*`).
- `data/curation/` — reviewed intermediate data (committed). `data/raw/` — downloads (ignored).
- `tests/` — vitest.

## Commands
- `npm run typecheck`, `npm test`
- `npm run enrich:aliases | enrich:survey | enrich:requires | enrich:build`

## Style
- Idiomatic modern TS: named exports, `type` imports, no `any`, zod schemas as the single source of types (`z.infer`).
- Pure functions for domain logic; I/O at the edges (scripts, server).
