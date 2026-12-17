import type { Change, Edge, Impact } from '../shared/index.ts';
import { suggestedCheck } from './diff.ts';
import { ordinal, type GraphIndex } from './graph.ts';

const firstHop: Partial<Record<Change['kind'], readonly Edge['type'][]>> = {
  LABEL_CHANGE: [],
  API_CONTRACT_CHANGE: ['SYNC_API', 'FALLBACK'],
  EVENT_SCHEMA_CHANGE: ['ASYNC_EVENT'],
  SCHEMA_CHANGE: ['DATA_READ', 'DATA_WRITE', 'CACHE'],
  AUTH_CHANGE: ['AUTH', 'SYNC_API'],
};

interface Witness {
  changeIndex: number;
  edge: Edge;
  previous?: Witness;
}

function collectSeeds(changes: Change[], graph: GraphIndex, side: Impact['side']): Witness[] {
  // Both change order and adjacency order are canonical, so no input-order tie breaker is needed.
  const seeds: Witness[] = [];
  for (const [changeIndex, change] of changes.entries()) {
    if (side === 'BASE' ? change.operation === 'ADD' : change.operation === 'REMOVE') continue;
    if (change.entity === 'EDGE') {
      const edge = graph.edges.get(change.id);
      if (edge) seeds.push({ changeIndex, edge });
      continue;
    }
    const allowed = firstHop[change.kind];
    for (const edge of graph.incoming.get(change.id) ?? []) {
      if (!allowed || allowed.includes(edge.type)) seeds.push({ changeIndex, edge });
    }
  }
  return seeds;
}

function search(graph: GraphIndex, seeds: Witness[], includeOptional: boolean): Map<string, Witness> {
  const found = new Map<string, Witness>();
  const queue: Witness[] = [];

  function enqueue(witness: Witness): void {
    const { edge } = witness;
    if ((!includeOptional && edge.optional) || found.has(edge.source)) return;
    found.set(edge.source, witness);
    queue.push(witness);
  }

  for (const seed of seeds) enqueue(seed);
  for (let head = 0; head < queue.length; head++) {
    const previous = queue[head];
    for (const edge of graph.incoming.get(previous.edge.source) ?? []) {
      enqueue({ changeIndex: previous.changeIndex, edge, previous });
    }
  }
  return found;
}

function explain(witness: Witness, changes: Change[], side: Impact['side'], optional: boolean): Impact {
  const edges: Edge[] = [];
  for (let hop: Witness | undefined = witness; hop; hop = hop.previous) edges.push(hop.edge);
  edges.reverse();

  const { changeIndex } = witness;
  const { kind, id } = changes[changeIndex];
  const componentId = witness.edge.source;
  const nodeIds = [edges[0].target, ...edges.map(edge => edge.source)];
  const path = [nodeIds[0], ...edges.map(edge => ` <-[${edge.type}]- ${edge.source}`)].join('');
  const reason = `${kind} on ${id} may affect ${componentId} via ${path} in ${side}.`;

  return {
    side, componentId, changeIndex, optional, nodeIds,
    distance: edges.length === 1 ? 'DIRECT' : 'INDIRECT',
    edgeIds: edges.map(edge => edge.id),
    types: edges.map(edge => edge.type),
    ruleId: `IMPACT.${kind}`,
    reason: optional ? `${reason} This path depends on optional behavior.` : reason,
    action: suggestedCheck[kind],
  };
}

export function findImpacts(changes: Change[], base: GraphIndex, candidate: GraphIndex): Impact[] {
  const impacts: Impact[] = [];
  const sides = [['BASE', base], ['CANDIDATE', candidate]] as const;
  for (const [side, graph] of sides) {
    const seeds = collectSeeds(changes, graph, side);
    const required = search(graph, seeds, false);
    const all = search(graph, seeds, true);
    for (const [id, fallback] of [...all].sort(([left], [right]) => ordinal(left, right))) {
      const witness = required.get(id);
      impacts.push(explain(witness ?? fallback, changes, side, witness === undefined));
    }
  }
  return impacts;
}
