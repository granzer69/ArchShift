import type { Component, Edge, Graph } from '../shared/index.ts';

export function ordinal(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function append<Key, Value>(index: Map<Key, Value[]>, key: Key, value: Value): void {
  const values = index.get(key);
  if (values) values.push(value);
  else index.set(key, [value]);
}

export function indexGraph(graph: Graph) {
  const nodes = new Map<string, Component>();
  const edges = new Map<string, Edge>();
  const incoming = new Map<string, Edge[]>();
  const outgoing = new Map<string, Edge[]>();

  for (const node of [...graph.nodes].sort((left, right) => ordinal(left.id, right.id))) {
    nodes.set(node.id, node);
  }
  for (const edge of [...graph.edges].sort((left, right) => ordinal(left.id, right.id))) {
    const normalized: Edge = {
      id: edge.id, source: edge.source, target: edge.target, type: edge.type,
      optional: edge.optional ?? false, sensitive: edge.sensitive ?? false,
    };
    edges.set(edge.id, normalized);
    append(incoming, edge.target, normalized);
    append(outgoing, edge.source, normalized);
  }

  return { nodes, edges, incoming, outgoing };
}

export type GraphIndex = ReturnType<typeof indexGraph>;
