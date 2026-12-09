import { useEffect, useState } from "react";
import { api, type AgentResult, type CoachNote, type ProfileView, type QuizResult, type Resource, type SkillContent, type Step } from "../api.ts";
import { useCatalog } from "../catalog.ts";
import { Reason } from "./Reason.tsx";
import { SourceBadge } from "./SourceBadge.tsx";

/** Side drawer for one step: learning material from the graph, the AI coach, and the optional quiz. */
export function StepDetails({ profileId, step, onClose, onView }: {
  profileId: string;
  step: Step;
  onClose: () => void;
  onView: (v: ProfileView) => void;
}) {
  const catalog = useCatalog();
  const skill = catalog.skills.get(step.skillId);
  const [content, setContent] = useState<SkillContent | null>(null);
  const [coach, setCoach] = useState<AgentResult<CoachNote> | null>(null);
  const [coaching, setCoaching] = useState(false);

  useEffect(() => {
    setContent(null);
    setCoach(null);
    if (skill?.hasContent) void api.skillContent(step.skillId).then(setContent);
  }, [step.skillId, skill?.hasContent]);

  const askCoach = async () => {
    setCoaching(true);
    try {
      // "Ask again" (a note is already shown) asks the model for a new answer
      setCoach(await api.coach(profileId, step.skillId, coach !== null));
    } finally {
      setCoaching(false);
    }
  };

  const grade = step.targetGrade === "expert" ? "senior" : step.targetGrade === "none" ? "junior" : step.targetGrade;

  return (
    <aside className="drawer" aria-label={`Step: ${skill?.name}`}>
      <div className="drawer-head">
        <h3>
          {skill?.name} <span className="muted">→ {step.targetGrade}</span>
        </h3>
        <button type="button" className="icon" title="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <p className="reasons">
        {step.reasons.map((r, i) => (
          <Reason key={i} reason={r} />
        ))}
      </p>

      {content && (
        <>
          <p>{content.summary}</p>
          <h4>Task for {grade}</h4>
          <p className="task">{content.tasks[grade]}</p>
          <h4>Read</h4>
          <Links resources={content.resources} />
          <h4>Self-check questions</h4>
          <ol className="small">
            {content.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </>
      )}

      <div className="card coach">
        <div className="card-head">
          <h4>Coach</h4>
          {coach && <SourceBadge result={coach} />}
          <button type="button" disabled={coaching} onClick={askCoach}>
            {coaching ? "Thinking…" : coach ? "Ask again" : "Coach me"}
          </button>
        </div>
        {coach && (
          <>
            <p>{coach.data.summary}</p>
            <ul className="small">
              {coach.data.learn.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <p>
              <strong>Mini project:</strong> {coach.data.miniProject}
            </p>
            <p>
              <strong>Check:</strong> {coach.data.checkQuestion}
            </p>
            {coach.data.resources.length > 0 && <Links resources={coach.data.resources} />}
          </>
        )}
      </div>

      {content && content.quiz.length > 0 && (
        <Quiz key={step.skillId} profileId={profileId} step={step} content={content} onView={onView} />
      )}
    </aside>
  );
}

function Links({ resources }: { resources: Resource[] }) {
  return (
    <ul className="links">
      {resources.map((r) => (
        <li key={r.url}>
          <a href={r.url} target="_blank" rel="noreferrer">
            {r.title}
          </a>{" "}
          <span className="muted small">{r.kind}</span>
        </li>
      ))}
    </ul>
  );
}

function Quiz({ profileId, step, content, onView }: { profileId: string; step: Step; content: SkillContent; onView: (v: ProfileView) => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => content.quiz.map(() => null));
  const [result, setResult] = useState<QuizResult | null>(null);

  const submit = async () => {
    const r = await api.submitQuiz(profileId, step.skillId, answers);
    setResult(r.result);
    onView(r.view);
  };

  return (
    <div className="card quiz">
      <div className="card-head">
        <h4>Quiz</h4>
        <span className="muted small">optional self-check{step.quiz ? ` · last score ${step.quiz.score}/${step.quiz.total}` : ""}</span>
      </div>
      {content.quiz.map((q, qi) => (
        <fieldset key={qi} disabled={result !== null}>
          <legend>{q.question}</legend>
          {q.options.map((o, oi) => {
            const mark = result && (oi === result.items[qi]?.answer ? "right" : answers[qi] === oi ? "wrong" : "");
            return (
              <label key={oi} className={`option ${mark || ""}`}>
                <input
                  type="radio"
                  name={`q${step.skillId}-${qi}`}
                  checked={answers[qi] === oi}
                  onChange={() => setAnswers((a) => a.map((x, i) => (i === qi ? oi : x)))}
                />
                {o}
              </label>
            );
          })}
          {result && <p className="muted small">{result.items[qi]?.why}</p>}
        </fieldset>
      ))}
      {result ? (
        <div className="row">
          <strong>
            Score {result.score}/{result.total}
          </strong>
          <button type="button" className="ghost" onClick={() => { setResult(null); setAnswers(content.quiz.map(() => null)); }}>
            Try again
          </button>
        </div>
      ) : (
        <button type="button" disabled={answers.some((a) => a === null)} onClick={submit}>
          Check answers
        </button>
      )}
    </div>
  );
}
