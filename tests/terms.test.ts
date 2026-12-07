import { beforeAll, describe, expect, it } from "vitest";
import { interpretFallback } from "../src/agent/interpret-goal.ts";
import { SkillGraph } from "../src/domain/skill-graph.ts";
import { TermDictionary } from "../src/domain/terms.ts";
import { loadEnrichedGraph } from "../src/graph/load.ts";

describe("TermDictionary", () => {
  const dict = new TermDictionary([
    { key: "node", term: "Node.js" },
    { key: "node", term: "Node" },
    { key: "go", term: "Go" },
    { key: "sql", term: "SQL" },
    { key: "pg", term: "PostgreSQL" },
    { key: "pbi", term: "Power BI" },
    { key: "bi", term: "BI" },
  ]);
  const keys = (text: string) => dict.match(text).map((m) => m.key);

  it("prefers the longest term and does not match inside words", () => {
    expect(keys("PostgreSQL and SQL")).toEqual(["pg", "sql"]);
    expect(keys("dashboards in Power BI")).toEqual(["pbi"]);
    expect(keys("MySQLish")).toEqual([]);
  });

  it("handles punctuation around terms", () => {
    expect(keys("I know node.js.")).toEqual(["node"]);
    expect(dict.match("I know node.js.")[0]?.term).toBe("node.js");
    expect(keys("(SQL), BI;")).toEqual(["sql", "bi"]);
  });

  it("matches everyday words only with the dictionary spelling", () => {
    expect(keys("I want to go into data")).toEqual([]);
    expect(keys("services in Go")).toEqual(["go"]);
  });
});

describe("dictionary fallback on the real graph", () => {
  let graph: SkillGraph;
  beforeAll(async () => {
    graph = new SkillGraph((await loadEnrichedGraph())!);
  });

  it("separates the current role from the target role and keeps extra skills", () => {
    const r = interpretFallback(
      graph,
      "I'm a senior backend developer (Python, Docker) and want to move into systems analysis at middle level, with BPMN and Tableau",
    );
    expect(r.goal).toEqual({ kind: "role", roleId: "systems-analyst", targetGrade: "middle" });
    const extras = r.extraSkillIds.map((id) => graph.name(id));
    expect(extras).toEqual(["Tableau"]); // BPMN is already a role skill
    expect(extras).not.toContain("Docker"); // mentioned before the cue: current stack
    expect(r.explanation).toContain("is not the goal");
  });

  it("uses role aliases", () => {
    expect(interpretFallback(graph, "become an SRE").goal).toMatchObject({ roleId: "devops-engineer" });
    expect(interpretFallback(graph, "I want to work as a BA").goal).toMatchObject({ roleId: "business-analyst" });
  });

  it("builds a stack or project goal from skills when no role is named", () => {
    const stack = interpretFallback(graph, "learn Kubernetes and Terraform");
    expect(stack.goal?.kind).toBe("stack");
    const project = interpretFallback(graph, "build a Telegram bot with FastAPI and PostgreSQL");
    expect(project.goal?.kind).toBe("project");
    if (project.goal?.kind === "project") {
      expect(project.goal.skillIds.map((id) => graph.name(id))).toEqual(["FastAPI", "PostgreSQL"]);
    }
  });

  it("returns no goal when nothing matches", () => {
    expect(interpretFallback(graph, "I want to be happy").goal).toBeNull();
  });
});
