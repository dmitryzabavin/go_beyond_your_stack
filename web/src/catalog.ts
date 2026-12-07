/** Read-only graph data (skills, roles) shared by all panels. */
import { createContext, useContext } from "react";
import type { Goal, Grade, Role, SkillInfo } from "./api.ts";

export const GRADES = ["none", "junior", "middle", "senior", "expert"] as const satisfies readonly Grade[];
export const TARGET_GRADES = GRADES.slice(1);

export class Catalog {
  readonly skills: ReadonlyMap<number, SkillInfo>;
  readonly roles: ReadonlyMap<string, Role>;

  constructor(skills: SkillInfo[], roles: Role[]) {
    this.skills = new Map(skills.map((s) => [s.id, s]));
    this.roles = new Map(roles.map((r) => [r.id, r]));
  }

  name(id: number): string {
    return this.skills.get(id)?.name ?? `#${id}`;
  }

  names(ids: readonly number[]): string {
    return ids.map((id) => this.name(id)).join(", ");
  }

  describeGoal(goal: Goal | null): string {
    if (!goal) return "No goal yet";
    switch (goal.kind) {
      case "role":
        return `${goal.targetGrade} ${this.roles.get(goal.roleId)?.name ?? goal.roleId}`;
      case "stack":
        return `${goal.label} (${goal.targetGrade})`;
      case "project":
        return `Project: ${goal.description} (${goal.targetGrade})`;
    }
  }
}

export const CatalogContext = createContext<Catalog | null>(null);

export function useCatalog(): Catalog {
  const c = useContext(CatalogContext);
  if (!c) throw new Error("useCatalog outside CatalogContext");
  return c;
}
