---
name: hackathon-project
description: "Proxify \"Go beyond your stack\" hackathon — TS/Node.js learning-path service, deadline 2026-12-09 09:00 CET"
metadata:
  node_type: memory
  type: project
  originSessionId: 1560026e-9b90-4f74-8976-cf44acc93a0a
  modified: 2026-12-07T10:12:08.935Z
---

User is building a solo entry for the Proxify hackathon "Go beyond your stack" in TypeScript (Node.js). Starter materials are in `go-beyond-your-stack-starter/` (README.md, STACK_TIERS.md, skills.json, .worklog/README.md).

Must demo 5 capabilities: skill profile, gap analysis (from skills.json graph), learning path, progress check, agent/LLM feature (incl. graceful LLM failure). Judged on idiomatic TS code and agent feature quality.

Constraints: own new public repo (starter is read-only); no secrets in repo; decision log in `.worklog/README.md` with D1..Dn IDs, logged with the first carrying commit, commits tagged `Decision: Dn` trailer; no squash/rebase/force-push; agent files + sanitized session logs submitted. Submission deadline Wed 2026-12-09 09:00 CET; demo video ≤3 min.

Timeline: 2026-12-07 is hackathon day 4 (so 12-08 = day 5); worklog "When" uses day numbers. Repo lives in `go_beyond_your_stack/` (local git, created via GitHub Desktop). LLM env vars are provider-neutral by user's choice: `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` (default DeepSeek) — never read `.env` values.

**Why:** Rules determine scoring/disqualification. **How to apply:** add `Decision: Dn` trailers to commits, update worklog incrementally, never commit secrets, keep README run instructions current.
