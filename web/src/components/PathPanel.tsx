import { api, type ProfileView, type Step, type StepStatus } from "../api.ts";
import { useCatalog } from "../catalog.ts";

type Run = (action: () => Promise<ProfileView>) => Promise<void>;

const STATUS_LABEL: Record<StepStatus, string> = { todo: "to do", in_progress: "in progress", done: "done" };

/** 3. Learning path: gaps in prerequisite order; progress is marked here. */
export function PathPanel({ view, run, onOpen, openId }: { view: ProfileView; run: Run; onOpen: (s: Step) => void; openId: number | null }) {
  const catalog = useCatalog();
  const steps = view.profile.path?.steps ?? [];
  const nextId = view.nextStep?.skillId;
  const done = steps.filter((s) => s.status === "done" && !s.obsolete).length;
  const total = steps.filter((s) => !s.obsolete).length;
  const setStatus = (s: Step, status: StepStatus) => run(() => api.setStepStatus(view.profile.id, s.skillId, status));

  return (
    <section className="panel">
      <h2>
        <span className="num">3</span> Learning path
        {total > 0 && (
          <span className="progress" title={`${done} of ${total} steps done`}>
            <span style={{ width: `${(100 * done) / total}%` }} />
          </span>
        )}
        {total > 0 && <span className="count">{done}/{total}</span>}
      </h2>
      {steps.length === 0 && <p className="muted">No steps yet.</p>}
      {view.nextStep === null && total > 0 && <p className="done-note">All steps done. Goal reached 🎉</p>}
      <ol className="steps">
        {steps.map((s, i) => {
          const isNext = s.skillId === nextId;
          const waitingFor = s.prerequisites.filter((p) => steps.find((x) => x.skillId === p)?.status !== "done");
          return (
            <li key={s.skillId} className={["step", `st-${s.status}`, isNext && "next", s.obsolete && "obsolete", openId === s.skillId && "open"].filter(Boolean).join(" ")}>
              <span className="idx">{i + 1}</span>
              <button type="button" className="link grow" onClick={() => onOpen(s)} title="Open learning material and coach">
                <span className="name">{catalog.name(s.skillId)}</span>
                <span className="muted small"> → {s.targetGrade}</span>
                {isNext && <span className="chip chip-next">Next</span>}
                {s.obsolete && <span className="chip" title="Done earlier; the current goal no longer needs it">no longer needed</span>}
                {s.quiz && <span className="chip" title="Optional self-check">quiz {s.quiz.score}/{s.quiz.total}</span>}
                {s.status !== "done" && waitingFor.length > 0 && <span className="muted small"> after {catalog.names(waitingFor)}</span>}
              </button>
              <span className={`pill pill-${s.status}`}>{STATUS_LABEL[s.status]}</span>
              {s.status === "todo" && isNext && (
                <button type="button" className="ghost small-btn" onClick={() => setStatus(s, "in_progress")}>
                  Start
                </button>
              )}
              {s.status !== "done" && (
                <button type="button" className="small-btn" onClick={() => setStatus(s, "done")} title="Done: your grade in this skill rises to the target">
                  Done
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
