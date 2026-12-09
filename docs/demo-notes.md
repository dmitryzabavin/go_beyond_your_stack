# Demo video notes

Working notes for the demo video. We add to this file as we build, then turn it into the final script.

## Constraints (from the challenge)

- Up to **3 minutes**, screen recording only.
- All five capabilities must be **visible on screen**: skill profile, gap analysis, learning path, progress check, agent feature.
- Judges also score how the agent feature behaves **when an LLM call fails**, so the video must show a failure and the fallback.

## Storyline (draft)

One persona, one goal change. This keeps the video short and shows replanning.

- **Persona:** a back-end developer (Python, SQL, Docker, Git).
- **Goal 1:** "become a systems analyst" (a role switch, not just a new stack; see D6).
- **Goal change:** switch the goal or add a skill mid-way to show what happens when the path changes.

| Time | Scene | Capability | What must be visible |
|---|---|---|---|
| 0:00–0:15 | Intro: what the service does, which stack | — | app title, stack |
| 0:15–0:35 | Seeded "Alex Rivera": skills with grade selectors, years; **Describe your goal** → *Interpret* → card "middle Systems analyst · AI · Also learn: Tableau" → *Apply goal* | Skill profile, Agent | profile, AI badge, extra skill |
| 0:35–1:00 | **2 Gaps**: current → required grade, chips "goal · 0.90" (hover: sources), "needed for BPMN", "added by you"; ✕ one gap, add one via picker | Gap analysis | reasons + provenance, add/remove |
| 1:00–1:25 | **3 Learning path**: Requirements Engineering *Next*, "after …" hints; open the step → task for middle, verified links, *Coach me* (AI badge, uses Python/REST) | Learning path, Agent | order, content, coach |
| 1:25–1:55 | Quiz (optional) → score chip; *Done* → progress bar, grade rises in profile, Next moves; **Pick a role** → Business analyst → *Set goal* | Progress check | done, next |
| 1:55–2:20 | **4 What changed**: − UML − JSON − API, "kept done", "order changed"; *Explain* → AI explanation naming the new next step | Progress check, Agent | path diff, explanation |
| 2:20–2:40 | Header toggle **AI: LLM → Fallback**; same kind of request ("become an SRE, also Terraform") → instant answer with *Fallback · switched off*; coach/explain still work | Agent feature | fallback badge |
| 2:40–3:00 | Data provenance and extensions | — | sources, ODbL attribution |

## Talking points collected so far

- **Done steps survive goal changes.** After switching to Business analyst, a done UML step stays in the path greyed out as "no longer needed", with its quiz score. Progress is never lost.

- **Starting point vs. enrichment.** The starter graph is a taxonomy: 100 nodes, 60 parent links, depth 2, no prerequisites, no roles. We kept it untouched and built an overlay where every edge says where it came from.
- **Real data, not guesses.** Role profiles come from the Stack Overflow Developer Survey 2025 (49,191 respondents, ODbL), not from an LLM's opinion.
- **Validated LLM output.** In stage 1 the LLM invented a survey term ("Figma", absent from the 2025 survey); the script rejected it automatically. Good 5-second example of why every LLM output is validated.
- **Human in the loop.** The LLM draft was reviewed: 25 of 100 nodes corrected (e.g. Jira ≠ Project Management skill; GitHub user ⇒ Git).
- **Beyond developers.** Analyst and manager roles via O\*NET and a few new nodes (requirements, BPMN, UML), because the survey has no systems analyst.
- **Reproducible build.** LLM responses are cached and committed; the enrichment builds without an API key.
- **Statistics that resist obvious traps.** First run: every role "needed" Git and HTML, and every skill's closest neighbour was Git. Lift (how much more often than average) fixed both. Also: managers in a developer survey are biased towards coders, so their profiles use only role-specific skills.
- **Choosing the right signal in O\*NET.** O\*NET's "Hot Technology" flag is market-wide (a systems analyst "needs" Photoshop); the per-occupation "In Demand" flag gives a short, credible list. We use the latter.
- **Every role skill shows its sources.** e.g. BI analyst → SQL: SO survey + O\*NET + curated. Good for a provenance tooltip in the UI.
- **A role the survey doesn't have.** Systems analyst is built from O\*NET + 6 new curated nodes (Requirements Engineering, UML, BPMN, …): a developer → systems analyst switch is a strong demo goal.
- **LLM proposes, graph checks, human decides.** 180 prerequisite proposals → 96 edges. Show 2–3 caught mistakes (Mobile → Android *and* iOS; iOS → C#; Agile → Project Management) and the review report. Cycles are broken and shortcuts removed automatically.
- **Reproducible without a key.** The whole enrichment reruns from the committed LLM cache with identical output.
- **Live numbers (day 4 check):** interpret goal ~1.4 s, coach ~2.6 s, explain ~0.9 s with DeepSeek; fallbacks are instant. The coach used what the persona already knows ("you already work with REST APIs and SQL…").
- **Grounding the LLM:** the change explainer first invented the next step; giving it the real next step from the plan fixed it. Every LLM answer is constrained to ids from our graph.
- **LLM ⇄ Fallback switch (D11).** Same sentence in both modes: "I'm a senior backend developer (Python, Docker) and want to move into systems analysis at middle level, also Tableau". LLM (~1.8 s) and fallback (~17 ms) both give *Systems analyst, middle, + Tableau*; the fallback explains which words matched which graph nodes and that "backend developer" is the *current* role, not the goal.
- **The LLM over-reached once:** it added Business Process Modeling as an "extra" skill nobody asked for; tightening the prompt fixed it. Extras are always filtered against the role's own skills.
- **Learning content you can trust (D12).** Every step has links, a task for the target grade, questions and a quiz. All 320 links were requested over HTTP; 14 dead ones were dropped (show one 404 in `docs/reports/content-review.md`). The LLM coach never writes links: they come only from the verified graph content.
- **LLM bias caught in data:** the model put the right quiz answer second 71% of the time; answers are re-positioned deterministically. Nice 5-second "we check the LLM's output statistically" moment.
- **Quiz is optional.** A self-check score is stored on the step; it never blocks *Done*.
- **The model proposes, the person corrects.** The proposal card has a target-grade selector filled with the interpreter's grade (middle unless the text names one); the user can change it before *Apply goal*.
- **The fallback is close to the LLM because the graph carries the knowledge.** Aliases, role profiles, prerequisites and per-node content are shared by both modes. The LLM adds free-text understanding and personal tailoring. Say it in the fallback scene.
- **Any LLM provider.** `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`: switch providers without code changes.

## To prepare before recording

- [x] A way to make the LLM fail on demand without restarting: header toggle **AI: LLM / Fallback**.
- [x] Seed data: `npm run seed` (run it **before** `npm start`: the server caches profiles in memory and would overwrite a seed made while it runs).
- [x] Badge in the UI showing `AI` / `Fallback · reason` per response.
- [x] Short provenance view: hover a "goal · weight" chip in Gaps to see its sources (SO survey, O*NET, curated).
- [ ] Record at 1366×860 or larger: three columns fit when a step is open.
- [ ] Rehearse to fit 3:00; record at a readable zoom level.
