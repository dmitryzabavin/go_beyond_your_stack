import { api, type GapItem, type ProfileView } from "../api.ts";
import { useCatalog } from "../catalog.ts";
import { Reason } from "./Reason.tsx";
import { SkillPicker } from "./SkillPicker.tsx";

type Run = (action: () => Promise<ProfileView>) => Promise<void>;

/** 2. Gaps: what the goal needs that the profile lacks; the user can add and remove items. */
export function GapsPanel({ view, run }: { view: ProfileView; run: Run }) {
  const catalog = useCatalog();
  const { profile, gaps, satisfied } = view;
  const { add, remove } = profile.gapOverrides;
  const save = (next: { add: number[]; remove: number[] }) => run(() => api.setGapOverrides(profile.id, next));

  const removeGap = (g: GapItem) => {
    const onlyManual = g.reasons.every((r) => r.kind === "manual");
    save({ add: add.filter((id) => id !== g.skillId), remove: onlyManual ? remove : [...remove, g.skillId] });
  };
  const addGap = (id: number) => save({ add: [...add, id], remove: remove.filter((x) => x !== id) });
  const restore = (id: number) => save({ add, remove: remove.filter((x) => x !== id) });

  const shown = new Set([...gaps.map((g) => g.skillId), ...satisfied.map((g) => g.skillId)]);

  return (
    <section className="panel">
      <h2>
        <span className="num">2</span> Gaps <span className="count">{gaps.length}</span>
      </h2>
      {!profile.goal && gaps.length === 0 ? (
        <p className="muted">Set a goal to see what is missing.</p>
      ) : (
        <ul className="list">
          {gaps.map((g) => (
            <li key={g.skillId} className="gap">
              <span className="name">{catalog.name(g.skillId)}</span>
              <span className="grades">
                <span className={`grade g-${g.currentGrade}`}>{g.currentGrade}</span> → <span className={`grade g-${g.requiredGrade}`}>{g.requiredGrade}</span>
              </span>
              <span className="reasons">
                {g.reasons.map((r, i) => (
                  <Reason key={i} reason={r} />
                ))}
              </span>
              <button type="button" className="icon" title="Not needed: remove from the gap list" onClick={() => removeGap(g)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <SkillPicker exclude={shown} onPick={addGap} placeholder="Add a skill to learn…" />
      </div>
      {remove.length > 0 && (
        <p className="muted small">
          Removed by you:{" "}
          {remove.map((id) => (
            <button key={id} type="button" className="chip chip-button" title="Restore" onClick={() => restore(id)}>
              {catalog.name(id)} ↺
            </button>
          ))}
        </p>
      )}
      {satisfied.length > 0 && (
        <details>
          <summary className="muted small">Already covered: {satisfied.length} skills</summary>
          <p className="small">
            {satisfied.map((g) => (
              <span key={g.skillId} className="chip chip-ok">
                {catalog.name(g.skillId)} · {g.currentGrade}
              </span>
            ))}
          </p>
        </details>
      )}
    </section>
  );
}
