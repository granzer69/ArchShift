import type { Change, Component, Edge, Graph } from '../shared/index.ts';
import { indexGraph, ordinal, type GraphIndex } from './graph.ts';

const metadataChanges = {
  api: 'API_CONTRACT_CHANGE',
  auth: 'AUTH_CHANGE',
  capacity: 'CAPACITY_CHANGE',
  config: 'CONFIG_CHANGE',
  event: 'EVENT_SCHEMA_CHANGE',
  schema: 'SCHEMA_CHANGE',
} as const;

const metadataKeys = Object.keys(metadataChanges) as Array<keyof typeof metadataChanges>;

export const suggestedCheck: Record<Change['kind'], string> = {
  ADD_COMPONENT: 'Wiring and replacement dependencies',
  REMOVE_COMPONENT: 'Wiring and replacement dependencies',
  API_CONTRACT_CHANGE: 'Consumer request and response compatibility',
  EVENT_SCHEMA_CHANGE: 'Subscriber deserialization and replay',
  SCHEMA_CHANGE: 'Readers, writers and cache invalidation',
  AUTH_CHANGE: 'Credentials and authorization paths',
  CAPACITY_CHANGE: 'Load and queue limits',
  CONFIG_CHANGE: 'Integration assumptions',
  KIND_CHANGE: 'Integration assumptions',
  LABEL_CHANGE: 'Display references only',
  DEPENDENCY_CHANGE: 'Wiring, retries and fallback behavior',
};

function semanticNode(node: Component) {
  const metadata: Component['metadata'] = {};
  for (const key of metadataKeys) {
    const value = node.metadata[key];
    if (value !== undefined) metadata[key] = value;
  }
  return { id: node.id, kind: node.kind, label: node.label, metadata };
}

function sameEdge(before: Edge, after: Edge): boolean {
  return before.source === after.source && before.target === after.target && before.type === after.type
    && before.optional === after.optional && before.sensitive === after.sensitive;
}

export function compareGraphs(base: GraphIndex, candidate: GraphIndex): Change[] {
  const changes: Change[] = [];
  const nodeIds = [...new Set([...base.nodes.keys(), ...candidate.nodes.keys()])].sort(ordinal);
  for (const id of nodeIds) {
    const before = base.nodes.get(id);
    const after = candidate.nodes.get(id);
    if (!before || !after) {
      changes.push({
        entity: 'NODE', id, field: '*',
        kind: after ? 'ADD_COMPONENT' : 'REMOVE_COMPONENT',
        operation: after ? 'ADD' : 'REMOVE',
        before: before ? semanticNode(before) : null,
        after: after ? semanticNode(after) : null,
      });
      continue;
    }
    if (before.kind !== after.kind) {
      changes.push({ entity: 'NODE', id, kind: 'KIND_CHANGE', field: 'kind', operation: 'UPDATE', before: before.kind, after: after.kind });
    }
    if (before.label !== after.label) {
      changes.push({ entity: 'NODE', id, kind: 'LABEL_CHANGE', field: 'label', operation: 'UPDATE', before: before.label, after: after.label });
    }
    for (const key of metadataKeys) {
      if (before.metadata[key] === after.metadata[key]) continue;
      changes.push({
        entity: 'NODE', id, kind: metadataChanges[key], field: `metadata.${key}`, operation: 'UPDATE',
        before: before.metadata[key] ?? null, after: after.metadata[key] ?? null,
      });
    }
  }

  const edgeIds = [...new Set([...base.edges.keys(), ...candidate.edges.keys()])].sort(ordinal);
  for (const id of edgeIds) {
    const before = base.edges.get(id);
    const after = candidate.edges.get(id);
    if (before && after && sameEdge(before, after)) continue;
    changes.push({
      entity: 'EDGE', id, kind: 'DEPENDENCY_CHANGE', field: '*',
      operation: !before ? 'ADD' : !after ? 'REMOVE' : 'UPDATE',
      before: before ?? null, after: after ?? null,
    });
  }
  return changes;
}

export function diff(base: Graph, candidate: Graph): Change[] {
  return compareGraphs(indexGraph(base), indexGraph(candidate));
}
