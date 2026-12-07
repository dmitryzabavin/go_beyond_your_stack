import type { DepEdge } from "../graph/dag.ts";
import type { EnrichedGraph, EnrichedNode, Role } from "../graph/schema.ts";

export interface RelatedSkill {
  readonly id: number;
  readonly weight: number;
}

export interface SearchHit {
  readonly id: number;
  readonly score: number;
}

const tokenize = (s: string): string[] =>
  s
    .toLowerCase()
    .split(/[^a-z0-9#+.]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter((t) => t.length > 1);

/** Read-only, indexed view of the enriched skill graph. Built once at startup. */
export class SkillGraph {
  readonly #nodes: Map<number, EnrichedNode>;
  readonly #requires: Map<number, number[]>;
  readonly #requiresEdges: DepEdge[];
  readonly #related: Map<number, RelatedSkill[]>;
  readonly #roles: Map<string, Role>;
  readonly #tokens: Map<number, Set<string>>;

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
    this.#tokens = new Map(
      graph.nodes.map((n) => [n.id, new Set([n.name, ...n.aliases].flatMap(tokenize))]),
    );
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

  /**
   * Skills whose names or aliases share tokens with `text`, best first.
   * Exact full-name matches score highest. Used by the non-LLM fallbacks.
   */
  search(text: string, limit = 10): SearchHit[] {
    const query = tokenize(text);
    const lower = ` ${text.toLowerCase()} `;
    const hits: SearchHit[] = [];
    for (const [id, tokens] of this.#tokens) {
      const node = this.#nodes.get(id)!;
      const fullName = [node.name, ...node.aliases].some((n) => lower.includes(` ${n.toLowerCase()} `));
      const overlap = query.filter((t) => tokens.has(t)).length;
      const score = (fullName ? 2 : 0) + overlap / Math.max(1, tokens.size);
      if (fullName || overlap > 0) hits.push({ id, score });
    }
    return hits.sort((a, b) => b.score - a.score || a.id - b.id).slice(0, limit);
  }
}
