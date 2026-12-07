import type { DepEdge } from "../graph/dag.ts";
import type { EnrichedGraph, EnrichedNode, Role } from "../graph/schema.ts";
import { TermDictionary, type TermEntry, type TermMatch } from "./terms.ts";

export interface RelatedSkill {
  readonly id: number;
  readonly weight: number;
}

/** What a dictionary term points to. */
export type GraphRef = { kind: "role"; id: string } | { kind: "skill"; id: number };

/** "Back-end developer" -> "backend developer", "back end developer". */
const spellings = (name: string): string[] => [name, name.replace(/-/g, ""), name.replace(/-/g, " ")];

/** Read-only, indexed view of the enriched skill graph. Built once at startup. */
export class SkillGraph {
  readonly #nodes: Map<number, EnrichedNode>;
  readonly #requires: Map<number, number[]>;
  readonly #requiresEdges: DepEdge[];
  readonly #related: Map<number, RelatedSkill[]>;
  readonly #roles: Map<string, Role>;
  readonly #terms: TermDictionary<GraphRef>;

  constructor(graph: EnrichedGraph) {
    this.#nodes = new Map(graph.nodes.map((n) => [n.id, n]));
    this.#roles = new Map(graph.roles.map((r) => [r.id, r]));
    this.#requires = new Map();
    this.#related = new Map();
    this.#requiresEdges = [];
    for (const e of graph.edges) {
      if (e.type === "requires") {
        this.#requiresEdges.push({ from: e.from, to: e.to });
        this.#requires.set(e.from, [...(this.#requires.get(e.from) ?? []), e.to]);
      } else if (e.type === "related") {
        const weight = e.weight ?? 0;
        this.#related.set(e.from, [...(this.#related.get(e.from) ?? []), { id: e.to, weight }]);
        this.#related.set(e.to, [...(this.#related.get(e.to) ?? []), { id: e.from, weight }]);
      }
    }
    // roles first: on equal length ("QA") the role wins; longer terms always win ("Power BI" over "BI")
    const entries: TermEntry<GraphRef>[] = [
      ...graph.roles.flatMap((r) =>
        [...spellings(r.name), ...r.aliases].map((term) => ({ key: { kind: "role", id: r.id } as const, term })),
      ),
      ...graph.nodes.flatMap((n) =>
        [...spellings(n.name), ...n.aliases].map((term) => ({ key: { kind: "skill", id: n.id } as const, term })),
      ),
    ];
    this.#terms = new TermDictionary(entries);
  }

  get nodes(): readonly EnrichedNode[] {
    return [...this.#nodes.values()];
  }

  get roles(): readonly Role[] {
    return [...this.#roles.values()];
  }

  get requiresEdges(): readonly DepEdge[] {
    return this.#requiresEdges;
  }

  has(id: number): boolean {
    return this.#nodes.has(id);
  }

  node(id: number): EnrichedNode {
    const n = this.#nodes.get(id);
    if (!n) throw new RangeError(`unknown skill ${id}`);
    return n;
  }

  name(id: number): string {
    return this.#nodes.get(id)?.name ?? `#${id}`;
  }

  role(id: string): Role | undefined {
    return this.#roles.get(id);
  }

  directPrerequisites(id: number): readonly number[] {
    return this.#requires.get(id) ?? [];
  }

  related(id: number): readonly RelatedSkill[] {
    return [...(this.#related.get(id) ?? [])].sort((a, b) => b.weight - a.weight);
  }

  /** Roles and skills mentioned in `text` (names, aliases, survey terms), in text order. */
  matchTerms(text: string): TermMatch<GraphRef>[] {
    return this.#terms.match(text);
  }
}
