/** Directed edge `from -> to`, meaning `from` depends on `to`. */
export interface DepEdge {
  readonly from: number;
  readonly to: number;
}

export type TopoResult =
  | { readonly ok: true; readonly order: number[] }
  | { readonly ok: false; readonly cycleNodes: number[] };

/**
 * Kahn's algorithm. Returns nodes ordered so that every dependency (`to`)
 * comes before its dependent (`from`). Among nodes that are ready at the
 * same time, `compare` decides (default: ascending id), so the order is
 * deterministic.
 */
export function topoSort(
  nodes: Iterable<number>,
  edges: readonly DepEdge[],
  compare: (a: number, b: number) => number = (a, b) => a - b,
): TopoResult {
  const nodeSet = new Set(nodes);
  const pending = new Map<number, number>(); // node -> number of unmet deps
  const dependents = new Map<number, number[]>(); // dep -> nodes that need it
  for (const n of nodeSet) pending.set(n, 0);

  for (const { from, to } of edges) {
    if (!nodeSet.has(from) || !nodeSet.has(to)) continue;
    pending.set(from, (pending.get(from) ?? 0) + 1);
    const list = dependents.get(to);
    if (list) list.push(from);
    else dependents.set(to, [from]);
  }

  const ready = [...pending].filter(([, c]) => c === 0).map(([n]) => n);
  const order: number[] = [];
  while (ready.length > 0) {
    ready.sort(compare);
    const n = ready.shift()!;
    order.push(n);
    for (const d of dependents.get(n) ?? []) {
      const left = pending.get(d)! - 1;
      pending.set(d, left);
      if (left === 0) ready.push(d);
    }
  }

  if (order.length === nodeSet.size) return { ok: true, order };
  const cycleNodes = [...pending].filter(([, c]) => c > 0).map(([n]) => n).sort((a, b) => a - b);
  return { ok: false, cycleNodes };
}

/** Finds one cycle as a list of edges, or `null` if the graph is acyclic. */
export function findCycle<E extends DepEdge>(edges: readonly E[]): E[] | null {
  const out = new Map<number, E[]>();
  for (const e of edges) {
    const list = out.get(e.from);
    if (list) list.push(e);
    else out.set(e.from, [e]);
  }
  const state = new Map<number, "visiting" | "done">();
  const stack: E[] = [];

  const visit = (n: number): E[] | null => {
    state.set(n, "visiting");
    for (const e of out.get(n) ?? []) {
      const s = state.get(e.to);
      if (s === "visiting") {
        const start = stack.findIndex((x) => x.from === e.to);
        return [...stack.slice(start === -1 ? stack.length : start), e];
      }
      if (s === undefined) {
        stack.push(e);
        const found = visit(e.to);
        if (found) return found;
        stack.pop();
      }
    }
    state.set(n, "done");
    return null;
  };

  for (const n of out.keys()) {
    if (state.get(n) === undefined) {
      const found = visit(n);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Transitive reduction of a DAG: drops an edge `a -> c` when `c` is still
 * reachable from `a` through other edges (e.g. `a -> b -> c`).
 * Returns kept and redundant edges. Assumes the input is acyclic.
 */
export function transitiveReduction<E extends DepEdge>(edges: readonly E[]): { kept: E[]; redundant: E[] } {
  const out = new Map<number, number[]>();
  for (const e of edges) {
    const list = out.get(e.from);
    if (list) list.push(e.to);
    else out.set(e.from, [e.to]);
  }
  const reachableAvoiding = (from: number, target: number, skipDirect: number): boolean => {
    const stack = (out.get(from) ?? []).filter((n) => n !== skipDirect);
    const seen = new Set<number>(stack);
    while (stack.length > 0) {
      const n = stack.pop()!;
      if (n === target) return true;
      for (const m of out.get(n) ?? []) {
        if (!seen.has(m)) {
          seen.add(m);
          stack.push(m);
        }
      }
    }
    return false;
  };
  const kept: E[] = [];
  const redundant: E[] = [];
  for (const e of edges) (reachableAvoiding(e.from, e.to, e.to) ? redundant : kept).push(e);
  return { kept, redundant };
}

/**
 * Removes edges until the graph is acyclic, each time dropping the weakest
 * edge of a found cycle (by `score`, lowest first). Returns kept and dropped edges.
 */
export function breakCycles<E extends DepEdge>(
  edges: readonly E[],
  score: (e: E) => number,
): { kept: E[]; dropped: E[] } {
  let kept = [...edges];
  const dropped: E[] = [];
  for (let cycle = findCycle(kept); cycle; cycle = findCycle(kept)) {
    const weakest = cycle.reduce((a, b) => (score(b) < score(a) ? b : a));
    kept = kept.filter((e) => e !== weakest);
    dropped.push(weakest);
  }
  return { kept, dropped };
}
