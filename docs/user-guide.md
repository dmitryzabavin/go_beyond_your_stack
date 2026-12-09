# User guide

What every control in the UI does. To start the app, see [Run it locally](../README.md#run-it-locally). After `npm run seed` the app opens on the demo profile **Alex Rivera**: a backend developer with Python, SQL, Docker and a few other skills, and no goal yet.

The screen has four numbered panels: **1 Profile**, **2 Gaps**, **3 Learning path** and **4 What changed**. Clicking a step in the path opens a fifth one, the **step panel**, on the right. Every change replans the path at once and adds an entry to *What changed*.

## Header

| Control | What it does |
|---|---|
| **Profile** (drop-down) | Switches between saved profiles. The app remembers your last choice in this browser. |
| **+ New profile** | Creates an empty profile called "New profile" (no skills, no goal) and opens it. |
| **AI: LLM / Fallback** | Turns the LLM on or off for the whole app, at runtime. In *Fallback* mode every AI feature answers from the skill graph. Use it to compare the two answers. |
| Text next to the switch | The model used in LLM mode, or "no API key: answers fall back" when `LLM_API_KEY` is not set. Without a key every answer is a fallback, whatever the switch says. |

## 1 Profile

**Skills**

| Control | What it does |
|---|---|
| **Name**, **Years in IT** | Your name and experience. The coach uses your experience to pitch its advice. |
| Grade selector next to a skill | Your current level: none, junior, middle, senior or expert. |
| **✕** next to a skill | Removes the skill from your profile. |
| **Add a skill…** (search field) | Finds a skill by name or alias (e.g. "JS" finds JavaScript). A new skill starts at junior. |
| **Save profile** | Saves the changes above and replans the path. It stays disabled until you change something. |

**Goal.** The line under *Goal* shows your current goal. You can set a goal in two ways, on two tabs.

| Control | What it does |
|---|---|
| **Describe your goal** tab | Lets you write the goal in your own words, e.g. *"I'm a backend developer and want to move into systems analysis, also Tableau"*. |
| **Interpret** | Sends the text to the goal interpreter (AI feature). It proposes a goal (a role, stack or project, with a target grade) and an **Also learn** list of extra skills you named. The explanation underneath says how the text was understood. Nothing changes until you apply the goal. |
| Grade selector on the proposal | The proposed target grade: what the text names (e.g. "senior"), middle if it names none. Change it before applying if the proposal got it wrong. |
| **Apply goal** | Sets the proposed goal with the selected grade and adds the extra skills as gaps. |
| **Pick a role** tab | Lets you choose a goal by hand: a role from the list and a target grade. |
| **Set goal** | Sets that role as the goal. |

## 2 Gaps

Gaps are the skills your goal needs that you don't have at the required grade yet. Each row shows **current → required grade** and why the skill is there:

- **goal · 0.62**: part of the goal's role profile. The number is the skill's weight in that profile. Hover the chip to see the data sources (Stack Overflow survey, O\*NET, curated, LLM-reviewed).
- **needed for X**: a prerequisite of another gap.
- **added by you**: you added it yourself.

| Control | What it does |
|---|---|
| **✕** | "Not needed": removes the gap and replans the path. The skill moves to *Removed by you*. |
| **Add a skill to learn…** | Adds any skill from the graph as a gap. Its missing prerequisites come with it. |
| **Removed by you: X ↺** | Puts the removed gap back. |
| **Already covered: N skills** | Expands to show the goal's skills you already have at the required grade. |

## 3 Learning path

The gaps in learning order: prerequisites come first; ties go to the more important skill. The bar and the **done/total** counter in the title show your progress.

| Element | Meaning |
|---|---|
| **Next** chip | The step to work on now: the first one whose prerequisites are all done. |
| *after X, Y* | Prerequisites of this step that are not done yet. |
| Status pill | *to do*, *in progress* or *done*. |
| **Start** | Marks the *Next* step as in progress. It appears only on that step. |
| **Done** | Marks the step done and raises your grade in that skill to the step's target. You can mark any step done, e.g. a skill you already learned elsewhere. |
| **no longer needed** chip | A step you finished earlier that the current goal no longer uses. Done work is never deleted. |
| **quiz 2/3** chip | Your last quiz score for this step. |
| Click a step's name | Opens the step panel. |

## Step panel

| Part | What it is |
|---|---|
| Reason chips | Why this step is in your path (same chips as in *Gaps*). |
| Summary, **Task for <grade>** | A short description of the skill and a practical task for your target grade. |
| **Read** | Learning links. Every one was checked when the graph was built. |
| **Self-check questions** | Questions you should be able to answer after the step. |
| **Coach me** / **Ask again** | The step coach (AI feature). In LLM mode it writes a plan for *you*, using your experience, the skills you already know and your goal: what to learn, a mini project, a check question and links. In Fallback mode it builds the plan from the step's learning content. The badge shows which one answered. |
| **Quiz** → **Check answers** | Optional self-check with 2–3 questions. After you check your answers you see the correct ones with explanations, and the score is saved on the step. **Try again** clears your answers. The quiz does not change your grade: only *Done* does. |
| **✕** | Closes the panel. |

## 4 What changed

One entry per change, newest first: the time, the cause (e.g. *goal changed to Systems Analyst; added Tableau*) and the diff:

- **+ X** / **− X**: steps added to or removed from the path;
- **kept done**: finished steps that stayed done;
- **order changed**: the same steps in a new order.

| Control | What it does |
|---|---|
| **Explain** / **Explain again** | Asks the change explainer (AI feature) for 2–3 sentences on what changed and why, including your real next step. The fallback is a sentence made from the diff. The explanation is saved with the entry. |

## The badges: AI and Fallback

Every answer from an AI feature carries a badge:

- **AI**: the answer comes from the LLM and passed validation.
- **Fallback · reason**: the answer was built from the skill graph, without the LLM. Possible reasons:

| Reason | Meaning |
|---|---|
| switched off | The header switch is set to *Fallback*. |
| no API key | `LLM_API_KEY` is not set. |
| LLM timed out | The model did not answer in time. |
| LLM error | The provider returned an error. |
| invalid LLM answer | The answer failed validation, e.g. wrong format or unknown skills. |

Gaps, the path and progress never use the LLM, so they work the same in both modes.
