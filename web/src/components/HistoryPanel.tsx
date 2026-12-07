import { useState } from "react";
import { api, type AgentResult, type PathChange, type Profile } from "../api.ts";
import { useCatalog } from "../catalog.ts";
import { SourceBadge } from "./SourceBadge.tsx";

/** 4. What changed: every replan with its diff, and an explanation on request. */
export function HistoryPanel({ profile, highlightId }: { profile: Profile; highlightId: string | null }) {
  const changes = [...profile.history].reverse();
  return (
    <section className="panel">
      <h2>
        <span className="num">4</span> What changed
      </h2>
      {changes.length === 0 && <p className="muted">Changes to the path will appear here.</p>}
      <ul className="history">
        {changes.map((c) => (
          <Change key={c.id} profileId={profile.id} change={c} highlight={c.id === highlightId} />
        ))}
      </ul>
    </section>
  );
}

function Change({ profileId, change, highlight }: { profileId: string; change: PathChange; highlight: boolean }) {
  const catalog = useCatalog();
  const [explained, setExplained] = useState<AgentResult<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const explanation = explained ?? (change.explanation ? { data: change.explanation.text, source: change.explanation.source } : null);

  const explain = async () => {
    setBusy(true);
    try {
      setExplained(await api.explain(profileId, change.id));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={highlight ? "change latest" : "change"}>
      <div className="change-head">
        <span className="muted small">{new Date(change.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        <strong className="grow">{change.cause}</strong>
        <button type="button" className="ghost small-btn" disabled={busy} onClick={explain}>
          {busy ? "…" : explanation ? "Explain again" : "Explain"}
        </button>
      </div>
      <p className="small">
        {change.added.map((id) => (
          <span key={`a${id}`} className="chip chip-add">+ {catalog.name(id)}</span>
        ))}
        {change.removed.map((id) => (
          <span key={`r${id}`} className="chip chip-remove">− {catalog.name(id)}</span>
        ))}
        {change.keptDone.length > 0 && <span className="chip chip-ok">kept done: {catalog.names(change.keptDone)}</span>}
        {change.reordered && <span className="chip">order changed</span>}
      </p>
      {explanation && (
        <p className="explanation">
          <SourceBadge result={explanation} /> {explanation.data}
        </p>
      )}
    </li>
  );
}
