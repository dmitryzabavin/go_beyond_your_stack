/**
 * Learning path: gap skills in prerequisite order. Progress is never lost:
 * steps already done stay at the top, marked obsolete if the goal no longer
 * needs them.
 */
import { topoSort } from "../graph/dag.ts";
import type { GapAnalysis } from "./gap.ts";
import type { LearningPath, Step } from "./profile.ts";
import type { SkillGraph } from "./skill-graph.ts";

export function buildPath(
  graph: SkillGraph,
  analysis: GapAnalysis,
  previous: LearningPath | null,
  now: Date = new Date(),
): LearningPath {
  const gapIds = new Set(analysis.gaps.map((g) => g.skillId));
  const relevant = new Set([...gapIds, ...analysis.satisfied.map((s) => s.skillId)]);
  const prevById = new Map(previous?.steps.map((s) => [s.skillId, s]));

  // done steps stay unless the skill became a gap again (e.g. a higher target grade)
  const keptDone: Step[] = (previous?.steps ?? [])
    .filter((s) => s.status === "done" && !gapIds.has(s.skillId))
    .map((s) => ({ ...s, obsolete: !relevant.has(s.skillId) }));

  const gapById = new Map(analysis.gaps.map((g) => [g.skillId, g]));
  const priority = (a: number, b: number) =>
    gapById.get(b)!.weight - gapById.get(a)!.weight || graph.name(a).localeCompare(graph.name(b));
  const edges = graph.requiresEdges.filter((e) => gapIds.has(e.from) && gapIds.has(e.to));
  const sorted = topoSort(gapIds, edges, priority);
  if (!sorted.ok) throw new Error(`requires edges have a cycle among ${sorted.cycleNodes.join(", ")}`);

  // Open steps are exactly the current gaps. A step done earlier is a gap again
  // only if the required grade went up, so it starts over; "in progress" is kept.
  const open: Step[] = sorted.order.map((skillId) => {
    const gap = gapById.get(skillId)!;
    const prev = prevById.get(skillId);
    return {
      skillId,
      targetGrade: gap.requiredGrade,
      status: prev?.status === "in_progress" ? "in_progress" : "todo",
      reasons: gap.reasons,
      prerequisites: graph.directPrerequisites(skillId).filter((p) => gapIds.has(p)),
      ...(prev?.quiz ? { quiz: prev.quiz } : {}),
    };
  });

  return { builtAt: now.toISOString(), steps: [...keptDone, ...open] };
}
