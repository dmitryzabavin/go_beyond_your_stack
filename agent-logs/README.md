# Agent files and session logs

This project was built with **Claude Code** (VS Code extension), working with the author in one long session that was compacted once.

| File | What it is |
|---|---|
| [../CLAUDE.md](../CLAUDE.md) | Project rules the agent follows: no secrets, decision log + `Decision: Dn` trailers, no history rewrite, starter graph is read-only, erasable TS syntax only |
| [session-1560026e.md](session-1560026e.md) | Readable transcript: user prompts, agent replies, tool calls (inputs and results clipped) |
| [session-1560026e.jsonl](session-1560026e.jsonl) | The same session as sanitized raw records (user, assistant, system), incl. the summary written at compaction |
| [memory/](memory/) | The agent's persistent notes for this project (rules, deadline, "collect demo remarks as we go") |

**How they were sanitized:** [`scripts/sanitize-logs.ts`](../scripts/sanitize-logs.ts).
- Only conversation records are kept. Account, credential, API-request and file-snapshot records are dropped, and so are all metadata fields except type, ids, timestamps and the message.
- Local paths become `<workspace>` / `<home>`. Names, e-mails, the GitHub handle and account ids become placeholders.
- The script fails if anything that looks like an API key, token, e-mail or leftover identifier remains.
- `.env` values were never read during the session; only variable names were shown.
