import { useState } from "react";
import { api, type AgentResult, type Goal, type GoalInterpretation, type Grade, type Profile, type ProfileSkill, type ProfileView } from "../api.ts";
import { TARGET_GRADES, useCatalog } from "../catalog.ts";
import { GradeSelect } from "./GradeSelect.tsx";
import { SkillPicker } from "./SkillPicker.tsx";
import { SourceBadge } from "./SourceBadge.tsx";

type Run = (action: () => Promise<ProfileView>) => Promise<void>;

/** 1. Profile: who you are (skills, grades, experience) and where you want to go (goal). */
export function ProfilePanel({ profile, run }: { profile: Profile; run: Run }) {
  return (
    <section className="panel">
      <h2>
        <span className="num">1</span> Profile
      </h2>
      {/* remount the editor when the stored skills change (e.g. a step marked done raised a grade) */}
      <SkillsEditor key={`${profile.id}:${JSON.stringify(profile.skills)}:${profile.name}`} profile={profile} run={run} />
      <GoalEditor key={profile.id} profile={profile} run={run} />
    </section>
  );
}

function SkillsEditor({ profile, run }: { profile: Profile; run: Run }) {
  const catalog = useCatalog();
  const [name, setName] = useState(profile.name);
  const [years, setYears] = useState(profile.experienceYears);
  const [skills, setSkills] = useState<ProfileSkill[]>(profile.skills);
  const dirty = name !== profile.name || years !== profile.experienceYears || JSON.stringify(skills) !== JSON.stringify(profile.skills);

  const setGrade = (skillId: number, grade: Grade) => setSkills((s) => s.map((x) => (x.skillId === skillId ? { ...x, grade } : x)));
  const save = () =>
    run(() => api.updateProfile(profile.id, { name: name.trim() || profile.name, experienceYears: years, skills, goal: profile.goal }));

  return (
    <div className="block">
      <div className="row">
        <label className="grow">
          <span className="label">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          <span className="label">Years in IT</span>
          <input type="number" min={0} max={60} value={years} onChange={(e) => setYears(Number(e.target.value))} className="narrow" />
        </label>
      </div>
      <span className="label">Skills</span>
      <ul className="skills">
        {skills.map((s) => (
          <li key={s.skillId}>
            <span className="grow">{catalog.name(s.skillId)}</span>
            <GradeSelect label={`${catalog.name(s.skillId)} grade`} value={s.grade} onChange={(g) => setGrade(s.skillId, g)} />
            <button type="button" className="icon" title="Remove skill" onClick={() => setSkills((x) => x.filter((y) => y.skillId !== s.skillId))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="row">
        <SkillPicker exclude={new Set(skills.map((s) => s.skillId))} onPick={(id) => setSkills((x) => [...x, { skillId: id, grade: "junior" }])} />
        <button type="button" disabled={!dirty} onClick={save}>
          Save profile
        </button>
      </div>
    </div>
  );
}

function GoalEditor({ profile, run }: { profile: Profile; run: Run }) {
  const catalog = useCatalog();
  const [tab, setTab] = useState<"describe" | "role">("describe");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<AgentResult<GoalInterpretation> | null>(null);
  const [roleId, setRoleId] = useState(profile.goal?.kind === "role" ? profile.goal.roleId : [...catalog.roles.keys()][0] ?? "");
  const [grade, setGrade] = useState<Grade>(profile.goal?.targetGrade ?? "middle");
  /** the interpreter's target grade, which the user may correct before applying */
  const [proposalGrade, setProposalGrade] = useState<Grade>("middle");

  const interpret = async () => {
    setBusy(true);
    try {
      const result = await api.interpretGoal(text);
      setProposalGrade(result.data.goal?.targetGrade ?? "middle");
      setProposal(result);
    } finally {
      setBusy(false);
    }
  };
  const apply = async (goal: Goal, extras: number[]) => {
    await run(() => api.setGoal(profile.id, goal, extras));
    setProposal(null);
  };

  return (
    <div className="block goal">
      <span className="label">Goal</span>
      <p className="current-goal">{catalog.describeGoal(profile.goal)}</p>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "describe"} className={tab === "describe" ? "tab active" : "tab"} onClick={() => setTab("describe")}>
          Describe your goal
        </button>
        <button type="button" role="tab" aria-selected={tab === "role"} className={tab === "role" ? "tab active" : "tab"} onClick={() => setTab("role")}>
          Pick a role
        </button>
      </div>

      {tab === "describe" ? (
        <>
          <textarea
            rows={3}
            value={text}
            placeholder="e.g. I'm a backend developer and want to move into systems analysis, also Tableau"
            onChange={(e) => setText(e.target.value)}
          />
          <button type="button" disabled={busy || text.trim().length < 3} onClick={interpret}>
            {busy ? "Thinking…" : "Interpret"}
          </button>
          {proposal && (
            <div className="card proposal">
              <div className="card-head">
                <strong>{catalog.describeGoal(proposal.data.goal && { ...proposal.data.goal, targetGrade: proposalGrade })}</strong>
                <SourceBadge result={proposal} />
              </div>
              {proposal.data.extraSkillIds.length > 0 && (
                <p>
                  Also learn:{" "}
                  {proposal.data.extraSkillIds.map((id) => (
                    <span key={id} className="chip">
                      {catalog.name(id)}
                    </span>
                  ))}
                </p>
              )}
              <p className="muted">{proposal.data.explanation}</p>
              {proposal.data.goal && (
                <div className="row">
                  <GradeSelect label="Target grade" value={proposalGrade} grades={TARGET_GRADES} onChange={setProposalGrade} />
                  <button type="button" onClick={() => apply({ ...proposal.data.goal!, targetGrade: proposalGrade }, proposal.data.extraSkillIds)}>
                    Apply goal
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="row">
          <select aria-label="Role" className="grow" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
            {[...catalog.roles.values()].map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <GradeSelect label="Target grade" value={grade} grades={TARGET_GRADES} onChange={setGrade} />
          <button type="button" onClick={() => apply({ kind: "role", roleId, targetGrade: grade }, [])}>
            Set goal
          </button>
        </div>
      )}
    </div>
  );
}
