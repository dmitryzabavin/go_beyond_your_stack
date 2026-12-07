import type { EnrichedGraph, NodeContent } from "../../src/graph/schema.ts";
import type { Profile } from "../../src/domain/profile.ts";
import { SkillGraph } from "../../src/domain/skill-graph.ts";

export const JS = 7;
export const REACT = 9;
export const TS = 26;
export const SQL = 92;
export const NEXT = 113;
export const GIT = 233;

export const REACT_CONTENT: NodeContent = {
  summary: "React is a UI library.",
  resources: [{ title: "React docs", url: "https://react.dev/learn", kind: "docs" }],
  tasks: { junior: "Build a counter.", middle: "Build a todo app with routing.", senior: "Design a component library." },
  questions: ["What is JSX?", "What are hooks?", "When does React re-render?"],
  quiz: [
    { question: "Hooks run in…", options: ["any order", "the same order every render", "classes only"], answer: 1, why: "Rules of hooks." },
    { question: "JSX compiles to…", options: ["HTML", "function calls", "CSS"], answer: 1, why: "createElement / jsx()." },
  ],
};

/** Tiny graph: Next.js -> React -> JavaScript, TypeScript -> JavaScript. */
export const fixtureGraph = (): SkillGraph => {
  const node = (id: number, name: string, aliases: string[] = []) =>
    ({ id, name, category: "language", aliases, origin: "base" }) as const;
  const graph: EnrichedGraph = {
    version: 1,
    generatedAt: "2026-12-07T00:00:00.000Z",
    sources: [{ id: "test", name: "test", license: "test", provides: "test" }],
    nodes: [
      node(JS, "JavaScript", ["JS"]),
      { ...node(REACT, "React.js", ["React"]), content: REACT_CONTENT },
      node(TS, "TypeScript", ["TS"]),
      node(SQL, "SQL"),
      node(NEXT, "Next.js"),
      node(GIT, "Git"),
    ],
    edges: [
      { from: REACT, to: JS, type: "requires", source: "test" },
      { from: TS, to: JS, type: "requires", source: "test" },
      { from: NEXT, to: REACT, type: "requires", source: "test" },
      { from: REACT, to: TS, type: "related", weight: 0.4, source: "test" },
    ],
    roles: [
      {
        id: "frontend",
        name: "Front-end developer",
        aliases: ["frontend"],
        sources: ["test"],
        skills: [
          { skillId: JS, weight: 0.9, sources: ["test"] },
          { skillId: GIT, weight: 0.85, sources: ["test"] },
          { skillId: REACT, weight: 0.7, sources: ["test"] },
          { skillId: TS, weight: 0.6, sources: ["test"] },
          { skillId: NEXT, weight: 0.4, sources: ["test"] },
          { skillId: SQL, weight: 0.2, sources: ["test"] },
        ],
      },
    ],
  };
  return new SkillGraph(graph);
};

export const profile = (patch: Partial<Profile> = {}): Profile => ({
  id: "p1",
  name: "Test",
  experienceYears: 3,
  skills: [],
  goal: null,
  gapOverrides: { add: [], remove: [] },
  path: null,
  history: [],
  ...patch,
});
