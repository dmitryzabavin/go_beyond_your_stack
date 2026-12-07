import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type AgentStatus, type LlmMode, type ProfileSummary, type ProfileView } from "./api.ts";
import { Catalog, CatalogContext } from "./catalog.ts";
import { GapsPanel } from "./components/GapsPanel.tsx";
import { Header } from "./components/Header.tsx";
import { HistoryPanel } from "./components/HistoryPanel.tsx";
import { PathPanel } from "./components/PathPanel.tsx";
import { ProfilePanel } from "./components/ProfilePanel.tsx";
import { StepDetails } from "./components/StepDetails.tsx";

const LAST_PROFILE_KEY = "gbys:last-profile";
const remember = (id: string) => {
  try {
    localStorage.setItem(LAST_PROFILE_KEY, id);
  } catch {
    /* storage unavailable: nothing to remember */
  }
};
const recall = (): string | null => {
  try {
    return localStorage.getItem(LAST_PROFILE_KEY);
  } catch {
    return null;
  }
};

export function App() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [view, setView] = useState<ProfileView | null>(null);
  const [openStepId, setOpenStepId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const report = (err: unknown) => setError(err instanceof ApiError ? `${err.status}: ${err.message}` : String(err));

  const select = useCallback(async (id: string) => {
    setOpenStepId(null);
    setView(await api.profile(id));
    remember(id);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [skills, roles, st, list] = await Promise.all([api.skills(), api.roles(), api.agentStatus(), api.profiles()]);
        setCatalog(new Catalog(skills, roles));
        setStatus(st);
        setProfiles(list);
        const last = recall();
        const first = list.find((p) => p.id === last) ?? list[0];
        if (first) await select(first.id);
      } catch (err) {
        report(err);
      }
    })();
  }, [select]);

  /** Every mutation returns the whole updated view (the server replans). */
  const run = useCallback(async (action: () => Promise<ProfileView>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      setView(next);
      setProfiles(await api.profiles());
    } catch (err) {
      report(err);
    } finally {
      setBusy(false);
    }
  }, []);

  const setMode = async (mode: LlmMode) => {
    try {
      setStatus(await api.setMode(mode));
    } catch (err) {
      report(err);
    }
  };

  const newProfile = () =>
    run(async () => {
      const created = await api.createProfile({ name: "New profile", experienceYears: 0, skills: [], goal: null });
      remember(created.profile.id);
      return created;
    });

  if (!catalog) {
    return <p className="loading">{error ? `Cannot reach the API (${error}). Is the server running?` : "Loading…"}</p>;
  }

  const openStep = view?.profile.path?.steps.find((s) => s.skillId === openStepId) ?? null;

  return (
    <CatalogContext value={catalog}>
      <Header
        status={status}
        onMode={setMode}
        profiles={profiles}
        currentId={view?.profile.id ?? null}
        onSelect={(id) => void select(id).catch(report)}
        onNew={newProfile}
      />
      {error && (
        <div className="error" role="alert">
          {error}
          <button type="button" className="icon" onClick={() => setError(null)}>
            ✕
          </button>
        </div>
      )}
      {view ? (
        <main className={openStep ? "layout with-drawer" : "layout"} aria-busy={busy}>
          <div className="col-left">
            <ProfilePanel profile={view.profile} run={run} />
          </div>
          <div className="col-main">
            <GapsPanel view={view} run={run} />
            <PathPanel view={view} run={run} openId={openStepId} onOpen={(s) => setOpenStepId(s.skillId)} />
            <HistoryPanel profile={view.profile} highlightId={view.change?.id ?? null} />
          </div>
          {openStep && (
            <StepDetails profileId={view.profile.id} step={openStep} onClose={() => setOpenStepId(null)} onView={setView} />
          )}
        </main>
      ) : (
        <p className="loading">No profiles yet. Create one with “+ New profile” or run <code>npm run seed</code>.</p>
      )}
    </CatalogContext>
  );
}
