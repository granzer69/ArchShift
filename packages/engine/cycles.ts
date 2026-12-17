import type { Edge } from '../shared/index.ts';
import { type GraphIndex } from './graph.ts';

function stronglyConnectedComponents(graph: GraphIndex): string[][] {
  const components: string[][] = [];
  const stack: string[] = [];
  const active = new Set<string>();
  const indices = new Map<string, number>();

  function visit(id: string): number {
    const index = indices.size;
    indices.set(id, index);
    stack.push(id);
    active.add(id);
    let low = index;

    for (const { target } of graph.outgoing.get(id) ?? []) {
      const targetIndex = indices.get(target);
      if (targetIndex === undefined) low = Math.min(low, visit(target));
      else if (active.has(target)) low = Math.min(low, targetIndex);
    }

    if (low === index) {
      const component: string[] = [];
      let next: string;
      do {
        next = stack.pop()!;
        active.delete(next);
        component.push(next);
      } while (next !== id);
      components.push(component);
    }
    return low;
  }

  for (const id of graph.nodes.keys()) {
    if (!indices.has(id)) visit(id);
  }
  return components;
}

function shortestReturn(graph: GraphIndex, members: Set<string>, first: Edge): Edge[] {
  const queue = [first.target];
  const predecessor = new Map<string, Edge>();
  const seen = new Set(queue);

  for (let head = 0; head < queue.length && !seen.has(first.source); head++) {
    for (const edge of graph.outgoing.get(queue[head]) ?? []) {
      if (!members.has(edge.target) || seen.has(edge.target)) continue;
      seen.add(edge.target);
      predecessor.set(edge.target, edge);
      queue.push(edge.target);
    }
  }

  if (!seen.has(first.source)) throw new Error('Cycle witness has no return path');
  const path: Edge[] = [];
  for (let id = first.source; id !== first.target; ) {
    const edge = predecessor.get(id)!;
    path.push(edge);
    id = edge.source;
  }
  path.push(first);
  return path.reverse();
}

export function cycleWitnesses(graph: GraphIndex): Edge[][] {
  const cycles: Edge[][] = [];
  for (const component of stronglyConnectedComponents(graph)) {
    const members = new Set(component);
    let first: Edge | undefined;
    for (const id of component) {
      for (const edge of graph.outgoing.get(id) ?? []) {
        if (members.has(edge.target) && (!first || edge.id < first.id)) first = edge;
      }
    }
    if (first) cycles.push(shortestReturn(graph, members, first));
  }
  return cycles;
}
