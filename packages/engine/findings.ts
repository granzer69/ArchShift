import type { Change, Contract, Edge, Finding, Registry } from '../shared/index.ts';
import { cycleWitnesses } from './cycles.ts';
import { ordinal, type GraphIndex } from './graph.ts';

const actions: Record<Finding['code'], string> = {
  FORBIDDEN_DEPENDENCY: 'Remove the edge or route through an allowed dependency.',
  NO_FRONTEND_DATABASE: 'Route database access through a service.',
  NO_SENSITIVE_EXTERNAL: 'Remove the transfer or keep sensitive data inside the system.',
  REQUIRE_FALLBACK: 'Add a FALLBACK edge to a different third component.',
  NO_CYCLES: 'Remove or redirect a dependency in the cycle.',
  MISSING_REFERENCE: 'Update or remove the registration.',
};

function firstIndex(indices: Iterable<number | undefined>): number | null {
  let first: number | null = null;
  for (const index of indices) {
    if (index !== undefined && (first === null || index < first)) first = index;
  }
  return first;
}

function isFallback(edge: Edge, primary: string): boolean {
  return edge.type === 'FALLBACK' && edge.target !== edge.source && edge.target !== primary;
}

export function findFindings(changes: Change[], base: GraphIndex, candidate: GraphIndex, registry: Registry): Finding[] {
  const edgeChanges = new Map<string, number>();
  const kindChanges = new Map<string, number>();
  const removals = new Map<string, number>();
  for (const [index, change] of changes.entries()) {
    if (change.entity === 'EDGE') edgeChanges.set(change.id, index);
    else if (change.kind === 'KIND_CHANGE') kindChanges.set(change.id, index);
    else if (change.kind === 'REMOVE_COMPONENT') removals.set(change.id, index);
  }

  const findings: Finding[] = [];
  function missingReferences(registrationId: string, references: string[]): void {
    const nodeIds = [...new Set(references.filter(id => !candidate.nodes.has(id)))].sort(ordinal);
    if (nodeIds.length === 0) return;
    findings.push({
      registrationId, code: 'MISSING_REFERENCE', severity: 'WARN', componentId: nodeIds[0],
      changeIndex: firstIndex(nodeIds.map(id => removals.get(id))), nodeIds, edgeIds: [],
      ruleId: 'CONTRACT.MISSING_REFERENCE',
      reason: `Registration ${registrationId} references missing components ${nodeIds.join(', ')}.`,
      action: actions.MISSING_REFERENCE,
    });
  }

  function violation(contract: Contract, edges: Edge[], reason: string, relatedChanges: Array<number | undefined> = []): void {
    const nodeIds = [edges[0].source, ...edges.map(edge => edge.target)];
    const edgeIds = edges.map(edge => edge.id);
    findings.push({
      registrationId: contract.id, code: contract.kind, severity: contract.severity,
      componentId: nodeIds[0], nodeIds, edgeIds,
      changeIndex: firstIndex([...relatedChanges, ...edgeIds.map(id => edgeChanges.get(id))]),
      ruleId: `CONTRACT.${contract.kind}`, reason, action: actions[contract.kind],
    });
  }

  let cycles: Edge[][] | undefined;
  for (const contract of registry.contracts) {
    switch (contract.kind) {
      case 'FORBIDDEN_DEPENDENCY': {
        const { source, target, type } = contract;
        missingReferences(contract.id, [source, target]);
        for (const edge of candidate.outgoing.get(source) ?? []) {
          if (edge.target !== target || (type && edge.type !== type)) continue;
          violation(contract, [edge], `${source} depends on ${target} through forbidden edge ${edge.id}.`);
        }
        break;
      }
      case 'REQUIRE_FALLBACK': {
        const { source, target } = contract;
        missingReferences(contract.id, [source, target]);
        const outgoing = candidate.outgoing.get(source) ?? [];
        const primary = outgoing.find(edge => edge.type === 'SYNC_API' && edge.target === target);
        if (!primary || outgoing.some(edge => isFallback(edge, target))) break;
        const lostFallbackChanges = (base.outgoing.get(source) ?? [])
          .filter(edge => isFallback(edge, target))
          .map(edge => edgeChanges.get(edge.id));
        violation(contract, [primary], `${source} has no alternative for its call to ${target}.`, lostFallbackChanges);
        break;
      }
      case 'NO_FRONTEND_DATABASE':
        for (const edge of candidate.edges.values()) {
          const { source, target } = edge;
          if (candidate.nodes.get(source)?.kind !== 'FRONTEND' || candidate.nodes.get(target)?.kind !== 'DATABASE') continue;
          violation(contract, [edge], `Frontend ${source} accesses database ${target} directly.`,
            [kindChanges.get(source), kindChanges.get(target)]);
        }
        break;
      case 'NO_SENSITIVE_EXTERNAL':
        for (const edge of candidate.edges.values()) {
          if (!edge.sensitive) continue;
          const external = [edge.source, edge.target].filter(id => candidate.nodes.get(id)?.kind === 'EXTERNAL');
          if (external.length === 0) continue;
          const wasExternal = [edge.source, edge.target].some(id => base.nodes.get(id)?.kind === 'EXTERNAL');
          const enablingChanges = wasExternal ? [] : external.map(id => kindChanges.get(id));
          violation(contract, [edge], `Sensitive edge ${edge.id} involves an external component.`, enablingChanges);
        }
        break;
      case 'NO_CYCLES':
        cycles ??= cycleWitnesses(candidate);
        for (const edges of cycles) {
          const cycle = [edges[0].source, ...edges.map(edge => edge.target)].join(' -> ');
          violation(contract, edges, `Dependencies form a cycle along ${cycle}.`);
        }
        break;
    }
  }

  for (const journey of registry.journeys) missingReferences(journey.id, journey.steps);
  for (const test of registry.tests) missingReferences(test.id, test.componentIds);
  return findings.sort((left, right) => ordinal(left.registrationId, right.registrationId)
    || ordinal(left.code, right.code)
    || ordinal(left.edgeIds[0] ?? left.nodeIds[0], right.edgeIds[0] ?? right.nodeIds[0]));
}
