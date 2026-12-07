import { describe, expect, it } from "vitest";
import { GraphIntegrityError, loadBaseSkills, parseBaseSkills } from "../src/graph/load.ts";

describe("loadBaseSkills", () => {
  it("loads the starter graph", async () => {
    const skills = await loadBaseSkills();
    expect(skills).toHaveLength(100);
    expect(skills.filter((s) => s.parent_id !== null)).toHaveLength(60);
  });

  it("resolves parents declared later in the array (Power Platform -> MS 365)", async () => {
    const skills = await loadBaseSkills();
    const platform = skills.find((s) => s.name === "Microsoft Power Platform");
    expect(platform?.parent_id).toBe(743);
    expect(skills.some((s) => s.id === 743)).toBe(true);
  });
});

describe("parseBaseSkills", () => {
  it("rejects unknown parents", () => {
    expect(() => parseBaseSkills([{ id: 1, name: "A", parent_id: 2 }])).toThrow(GraphIntegrityError);
  });

  it("rejects duplicate ids", () => {
    const dup = [
      { id: 1, name: "A", parent_id: null },
      { id: 1, name: "B", parent_id: null },
    ];
    expect(() => parseBaseSkills(dup)).toThrow(/duplicate/);
  });
});
