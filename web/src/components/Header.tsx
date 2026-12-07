import type { AgentStatus, LlmMode, ProfileSummary } from "../api.ts";

export function Header({ status, onMode, profiles, currentId, onSelect, onNew }: {
  status: AgentStatus | null;
  onMode: (mode: LlmMode) => void;
  profiles: ProfileSummary[];
  currentId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <header className="header">
      <div className="brand">
        <strong>Go beyond your stack</strong>
        <span className="muted">learning paths from a skill graph</span>
      </div>
      <div className="header-controls">
        <label className="inline">
          <span className="muted">Profile</span>
          <select value={currentId ?? ""} onChange={(e) => onSelect(e.target.value)}>
            {currentId === null && <option value="">—</option>}
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="ghost" onClick={onNew}>
          + New profile
        </button>
        {status && (
          <div className="mode" role="group" aria-label="AI mode">
            <span className="muted">AI</span>
            {(["llm", "fallback"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={status.mode === m ? `seg active ${m}` : "seg"}
                aria-pressed={status.mode === m}
                onClick={() => onMode(m)}
              >
                {m === "llm" ? "LLM" : "Fallback"}
              </button>
            ))}
            <span className="muted small" title="Model used in LLM mode">
              {status.configured ? status.model : "no API key: answers fall back"}
            </span>
          </div>
        )}
      </div>
    </header>
  );
}
