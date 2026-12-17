import { describe, expect, it } from 'vitest';
import { edgeTypes, graph, type Change, type Component, type Contract, type Edge, type Graph, type Registry } from '../shared/index.ts';
import { analyze, diff } from './index.ts';

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const node = (n: number, overrides: Partial<Component> = {}): Component => ({
  id: id(n), kind: 'SERVICE', label: `Component ${n}`, position: { x: 0, y: 0 }, metadata: {}, ...overrides,
});
const edge = (n: number, source: number, target: number, type: Edge['type'], flags: Partial<Pick<Edge, 'optional' | 'sensitive'>> = {}): Edge => ({
  id: id(100 + n), source: id(source), target: id(target), type, optional: false, sensitive: false, ...flags,
});
const contractData = (n: number, severity: Contract['severity'] = 'BLOCK') => ({ id: id(1000 + n), name: `Rule ${n}`, severity });
const model = (nodes: Component[], edges: Edge[] = []): Graph => ({ nodes, edges });
const empty = model([]);
const binding = { baseVersion: 1, rulesRevision: 2, proposalRevision: 3, engineVersion: 1 };
const registry = (overrides: Partial<Registry> = {}): Registry => ({ contracts: [], journeys: [], tests: [], ...overrides });

describe('semantic diff', () => {
  it('ignores layout, array order, metadata key order and omitted false flags', () => {
    const before = model([node(1, { metadata: { api: 'v1', config: 'preset' } }), node(2)], [edge(1, 1, 2, 'SYNC_API')]);
    const { optional, sensitive, ...wireEdge } = before.edges[0];
    const after = graph.parse({
      nodes: [node(2), node(1, { metadata: { config: 'preset', api: 'v1' }, position: { x: 20, y: -100 } })],
      edges: [wireEdge],
    });
    expect(optional).toBe(false);
    expect(sensitive).toBe(false);
    expect(diff(before, after)).toEqual([]);
  });

  it('retains absent tags, semantic objects and the full old and new edge', () => {
    const previous = edge(1, 1, 2, 'SYNC_API');
    const changed = edge(1, 3, 1, 'DATA_READ', { optional: true, sensitive: true });
    const removed = edge(2, 2, 1, 'CACHE');
    const added = edge(3, 1, 3, 'AUTH');
    const b1 = node(1, { metadata: { schema: 'v1', api: 'v1' } });
    const c1 = node(1, { kind: 'DATABASE', label: 'Data', metadata: { api: 'v2', event: 'published' } });
    const { position: oldPosition, ...removedComponent } = node(2);
    const { position: newPosition, ...addedComponent } = node(3);
    expect(oldPosition).toEqual(newPosition);

    expect(diff(model([node(2), b1], [removed, previous]), model([node(3), c1], [added, changed]))).toEqual([
      { entity: 'NODE', id: id(1), kind: 'KIND_CHANGE', field: 'kind', operation: 'UPDATE', before: 'SERVICE', after: 'DATABASE' },
      { entity: 'NODE', id: id(1), kind: 'LABEL_CHANGE', field: 'label', operation: 'UPDATE', before: b1.label, after: c1.label },
      { entity: 'NODE', id: id(1), kind: 'API_CONTRACT_CHANGE', field: 'metadata.api', operation: 'UPDATE', before: 'v1', after: 'v2' },
      { entity: 'NODE', id: id(1), kind: 'EVENT_SCHEMA_CHANGE', field: 'metadata.event', operation: 'UPDATE', before: null, after: 'published' },
      { entity: 'NODE', id: id(1), kind: 'SCHEMA_CHANGE', field: 'metadata.schema', operation: 'UPDATE', before: 'v1', after: null },
      { entity: 'NODE', id: id(2), kind: 'REMOVE_COMPONENT', field: '*', operation: 'REMOVE', before: removedComponent, after: null },
      { entity: 'NODE', id: id(3), kind: 'ADD_COMPONENT', field: '*', operation: 'ADD', before: null, after: addedComponent },
      { entity: 'EDGE', id: previous.id, kind: 'DEPENDENCY_CHANGE', field: '*', operation: 'UPDATE', before: previous, after: changed },
      { entity: 'EDGE', id: removed.id, kind: 'DEPENDENCY_CHANGE', field: '*', operation: 'REMOVE', before: removed, after: null },
      { entity: 'EDGE', id: added.id, kind: 'DEPENDENCY_CHANGE', field: '*', operation: 'ADD', before: null, after: added },
    ]);
  });

  it.each(['optional', 'sensitive'] as const)('treats a %s flag edit as a dependency update', flag => {
    const before = model([node(1), node(2)], [edge(1, 1, 2, 'SYNC_API')]);
    const after = model(before.nodes, [edge(1, 1, 2, 'SYNC_API', { [flag]: true })]);
    expect(diff(before, after)).toEqual([
      { entity: 'EDGE', id: id(101), kind: 'DEPENDENCY_CHANGE', field: '*', operation: 'UPDATE', before: before.edges[0], after: after.edges[0] },
    ]);
  });
});

describe('impact traversal', () => {
  const firstHopCases: [Change['kind'], Partial<Component>, readonly Edge['type'][]][] = [
    ['API_CONTRACT_CHANGE', { metadata: { api: 'v2' } }, ['SYNC_API', 'FALLBACK']],
    ['EVENT_SCHEMA_CHANGE', { metadata: { event: 'v2' } }, ['ASYNC_EVENT']],
    ['SCHEMA_CHANGE', { metadata: { schema: 'v2' } }, ['DATA_READ', 'DATA_WRITE', 'CACHE']],
    ['AUTH_CHANGE', { metadata: { auth: 'v2' } }, ['SYNC_API', 'AUTH']],
    ['CAPACITY_CHANGE', { metadata: { capacity: 'v2' } }, edgeTypes],
    ['CONFIG_CHANGE', { metadata: { config: 'v2' } }, edgeTypes],
    ['KIND_CHANGE', { kind: 'DATABASE' }, edgeTypes],
    ['LABEL_CHANGE', { label: 'New label' }, []],
  ];

  it.each(firstHopCases)('filters the first hop for %s and allows all types thereafter', (kind, update, allowed) => {
    const before = model([node(1), node(1000), ...edgeTypes.flatMap((_, index) => [node(index + 2), node(index + 20)])], [
      ...edgeTypes.map((type, index) => edge(index, index + 2, 1, type)),
      ...edgeTypes.map((type, index) => edge(index + 20, index + 20, index + 2, type)),
    ]);
    const after = model([node(1, update), ...before.nodes.slice(1)], before.edges);
    const report = analyze(before, after, registry(), binding);
    expect(report.changes.map(change => change.kind)).toEqual([kind]);
    expect(report.impacts.map(({ side, componentId, distance }) => [side, componentId, distance])).toEqual(
      ['BASE', 'CANDIDATE'].flatMap(side => (['DIRECT', 'INDIRECT'] as const).flatMap(distance => edgeTypes.flatMap((type, index) => (
        allowed.includes(type) ? [[side, id(index + (distance === 'DIRECT' ? 2 : 20)), distance]] : []
      )))),
    );
    for (const impact of report.impacts) {
      expect(impact.changeIndex).toBe(0);
      expect(impact.nodeIds[0]).toBe(id(1));
      expect(impact.nodeIds.at(-1)).toBe(impact.componentId);
      expect(impact.optional).toBe(false);
    }
  });

  it.each(['ADD', 'REMOVE'] as const)('seeds every edge type only on the relevant side for component %s', operation => {
    const disconnected = model(edgeTypes.map((_, index) => node(index + 2)));
    const connected = model([node(1), ...disconnected.nodes], edgeTypes.map((type, index) => edge(index, index + 2, 1, type)));
    const report = operation === 'ADD' ? analyze(disconnected, connected, registry(), binding) : analyze(connected, disconnected, registry(), binding);
    expect(report.impacts.map(({ side, componentId, changeIndex, distance }) => [side, componentId, changeIndex, distance])).toEqual(
      edgeTypes.map((_, index) => [operation === 'ADD' ? 'CANDIDATE' : 'BASE', id(index + 2), 0, 'DIRECT']),
    );
  });

  it('reports an isolated semantic edit without inventing an impact', () => {
    const report = analyze(model([node(1)]), model([node(1, { metadata: { api: 'new' } })]), registry(), binding);
    expect(report.changes).toHaveLength(1);
    expect(report.impacts).toEqual([]);
  });

  it('seeds the old and new edge sources without crossing graph sides or implicating a target', () => {
    const nodes = [node(1), node(2), node(3), node(4), node(5), node(6)];
    const fixed = [edge(2, 5, 1, 'CACHE'), edge(3, 6, 3, 'DEPLOYMENT')];
    const previous = edge(1, 1, 2, 'SYNC_API');
    const next = edge(1, 3, 4, 'AUTH');
    const report = analyze(model(nodes, [previous, ...fixed]), model(nodes, [next, ...fixed]), registry(), binding);
    expect(report.impacts.map(({ side, nodeIds, types }) => [side, nodeIds, types])).toEqual([
      ['BASE', [id(2), id(1)], ['SYNC_API']],
      ['BASE', [id(2), id(1), id(5)], ['SYNC_API', 'CACHE']],
      ['CANDIDATE', [id(4), id(3)], ['AUTH']],
      ['CANDIDATE', [id(4), id(3), id(6)], ['AUTH', 'DEPLOYMENT']],
    ]);
  });

  it('prefers a longer required path to an optional shortcut and marks optional-only tails', () => {
    const before = model([node(1), node(2), node(3), node(4), node(5)], [
      edge(1, 3, 1, 'ASYNC_EVENT', { optional: true }),
      edge(2, 2, 1, 'ASYNC_EVENT'),
      edge(3, 3, 2, 'AUTH'),
      edge(4, 4, 3, 'CACHE', { optional: true }),
      edge(5, 5, 1, 'ASYNC_EVENT', { optional: true }),
    ]);
    const after = model([node(1, { metadata: { event: 'v2' } }), ...before.nodes.slice(1)], before.edges);
    const impacts = analyze(before, after, registry(), binding).impacts.filter(impact => impact.side === 'CANDIDATE');
    expect(impacts.map(({ componentId, edgeIds, distance, optional }) => [componentId, edgeIds, distance, optional])).toEqual([
      [id(2), [id(102)], 'DIRECT', false],
      [id(3), [id(102), id(103)], 'INDIRECT', false],
      [id(4), [id(101), id(104)], 'INDIRECT', true],
      [id(5), [id(105)], 'DIRECT', true],
    ]);
    expect(impacts[2]).toMatchObject({
      ruleId: 'IMPACT.EVENT_SCHEMA_CHANGE',
      reason: `EVENT_SCHEMA_CHANGE on ${id(1)} may affect ${id(4)} via ${id(1)} <-[ASYNC_EVENT]- ${id(3)} <-[CACHE]- ${id(4)} in CANDIDATE. This path depends on optional behavior.`,
      action: 'Subscriber deserialization and replay',
    });
  });

  it('breaks shortest-path ties by seed change, then edge ID, and terminates on cycles', () => {
    const nodes = [node(1), node(2), node(3), node(4), node(5), node(6)];
    const before = model(nodes, [
      edge(6, 5, 3, 'AUTH'), edge(5, 5, 4, 'CACHE'),
      edge(4, 4, 1, 'SYNC_API'), edge(3, 3, 1, 'SYNC_API'),
      edge(2, 3, 2, 'SYNC_API'), edge(1, 1, 3, 'CACHE'),
      edge(7, 6, 3, 'AUTH'), edge(8, 6, 3, 'CACHE'),
    ]);
    const after = model([node(1, { metadata: { api: 'new' } }), node(2, { metadata: { api: 'new' } }), ...nodes.slice(2)], before.edges);
    const impacts = analyze(before, after, registry(), binding).impacts.filter(impact => impact.side === 'BASE');
    expect(impacts.map(({ componentId, changeIndex, edgeIds }) => [componentId, changeIndex, edgeIds])).toEqual([
      [id(1), 0, [id(103), id(101)]],
      [id(3), 0, [id(103)]],
      [id(4), 0, [id(104)]],
      [id(5), 0, [id(103), id(106)]],
      [id(6), 0, [id(103), id(107)]],
    ]);
  });
});

describe('candidate policy and evidence', () => {
  it.each(['WARN', 'BLOCK'] as const)('evaluates every contract with %s severity even with an empty diff', severity => {
    const same = model([node(1, { kind: 'FRONTEND' }), node(2, { kind: 'DATABASE' }), node(3, { kind: 'EXTERNAL' })], [
      edge(1, 1, 2, 'SYNC_API', { optional: true }), edge(2, 1, 2, 'FALLBACK'),
      edge(3, 2, 3, 'AUTH', { optional: true, sensitive: true }), edge(4, 3, 1, 'AUTH', { sensitive: true }),
      edge(5, 3, 3, 'CACHE'),
    ]);
    const rules = registry({ contracts: [
      { ...contractData(5, severity), kind: 'NO_CYCLES' },
      { ...contractData(4, severity), kind: 'REQUIRE_FALLBACK', source: id(1), target: id(2) },
      { ...contractData(3, severity), kind: 'NO_SENSITIVE_EXTERNAL' },
      { ...contractData(2, severity), kind: 'NO_FRONTEND_DATABASE' },
      { ...contractData(1, severity), kind: 'FORBIDDEN_DEPENDENCY', source: id(1), target: id(2), type: 'SYNC_API' },
    ] });
    const report = analyze(same, same, rules, binding);
    expect(report.findings.map(({ code, edgeIds }) => [code, edgeIds])).toEqual([
      ['FORBIDDEN_DEPENDENCY', [id(101)]], ['NO_FRONTEND_DATABASE', [id(101)]], ['NO_FRONTEND_DATABASE', [id(102)]],
      ['NO_SENSITIVE_EXTERNAL', [id(103)]], ['NO_SENSITIVE_EXTERNAL', [id(104)]],
      ['REQUIRE_FALLBACK', [id(101)]], ['NO_CYCLES', [id(101), id(103), id(104)]],
    ]);
    for (const finding of report.findings) {
      expect(finding.severity).toBe(severity);
      expect(finding.changeIndex).toBeNull();
      expect(finding.ruleId).toBe(`CONTRACT.${finding.code}`);
      expect(finding.componentId).toBe(finding.nodeIds[0]);
    }
    expect(report.findings[3]).toMatchObject({
      nodeIds: [id(2), id(3)], reason: `Sensitive edge ${id(103)} involves an external component.`,
      action: 'Remove the transfer or keep sensitive data inside the system.',
    });
  });

  it('checks only matching directed edges and attributes enabling kind changes ahead of edge changes', () => {
    const nodes = [node(1), node(2, { kind: 'DATABASE' }), node(3)];
    const edges = [edge(1, 1, 2, 'SYNC_API'), edge(2, 2, 1, 'AUTH'), edge(3, 3, 1, 'DEPLOYMENT', { sensitive: true })];
    const after = model([node(1, { kind: 'FRONTEND' }), nodes[1], node(3, { kind: 'EXTERNAL' })], [
      ...edges.slice(0, 2), edge(3, 3, 1, 'DEPLOYMENT', { sensitive: true, optional: true }),
    ]);
    const rules = registry({ contracts: [
      { ...contractData(1), kind: 'NO_FRONTEND_DATABASE' }, { ...contractData(2), kind: 'NO_SENSITIVE_EXTERNAL' },
      { ...contractData(3), kind: 'FORBIDDEN_DEPENDENCY', source: id(1), target: id(3) },
      { ...contractData(4), kind: 'FORBIDDEN_DEPENDENCY', source: id(1), target: id(2), type: 'AUTH' },
    ] });
    expect(analyze(model(nodes, edges), after, rules, binding).findings.map(({ code, changeIndex }) => [code, changeIndex])).toEqual([
      ['NO_FRONTEND_DATABASE', 0], ['NO_SENSITIVE_EXTERNAL', 1],
    ]);
  });

  it('reports one cycle per SCC with the lowest internal edge and the sorted shortest directed return', () => {
    const nodes = [node(1), node(2), node(3), node(4), node(5), node(6), node(7)];
    const edges = [
      edge(1, 2, 1, 'DEPLOYMENT'), // Lower than the cycle edges, but crosses components.
      edge(2, 2, 3, 'ASYNC_EVENT', { optional: true }),
      edge(3, 3, 5, 'AUTH'), edge(4, 3, 4, 'CACHE'), edge(5, 4, 2, 'SYNC_API'), edge(6, 5, 2, 'SYNC_API'),
      edge(7, 6, 6, 'CACHE'), edge(8, 3, 7, 'AUTH'),
    ];
    const rules = registry({ contracts: [{ ...contractData(1), kind: 'NO_CYCLES' }] });
    const report = analyze(model(nodes, edges.filter(({ id: key }) => key !== id(106))), model(nodes, edges), rules, binding);
    expect(report.findings.map(({ nodeIds, edgeIds, changeIndex }) => [nodeIds, edgeIds, changeIndex])).toEqual([
      [[id(2), id(3), id(5), id(2)], [id(102), id(103), id(106)], 0],
      [[id(6), id(6)], [id(107)], null],
    ]);
    expect(report.findings[0].reason).toBe(`Dependencies form a cycle along ${[2, 3, 5, 2].map(id).join(' -> ')}.`);
  });

  it.each(['remove', 'retarget', 'retype'] as const)('links the loss of a previously valid fallback when a proposal can %s it', operation => {
    const nodes = [node(1), node(2), node(3)];
    const primary = edge(1, 1, 2, 'SYNC_API');
    const fallback = edge(2, 1, 3, 'FALLBACK', { optional: true });
    const invalid = [primary, edge(3, 1, 1, 'FALLBACK')];
    if (operation === 'retarget') invalid.push(edge(2, 1, 2, 'FALLBACK'));
    if (operation === 'retype') invalid.push(edge(2, 1, 3, 'AUTH'));
    const rules = registry({ contracts: [{ ...contractData(1), kind: 'REQUIRE_FALLBACK', source: id(1), target: id(2) }] });
    const before = model(nodes, [primary, fallback]);
    expect(analyze(before, before, rules, binding).findings).toEqual([]);
    expect(analyze(before, model(nodes, invalid), rules, binding).findings).toMatchObject([
      { edgeIds: [primary.id], changeIndex: 0, action: 'Add a FALLBACK edge to a different third component.' },
    ]);
  });
});

describe('report traceability and bounds', () => {
  it('links repeated and missing journey steps, filters mappings, and orders blueprint tasks', () => {
    const edges = [edge(1, 2, 1, 'ASYNC_EVENT'), edge(2, 3, 2, 'SYNC_API'), edge(3, 6, 1, 'DATA_READ')];
    const before = model([node(1), node(2), node(3), node(4), node(5), node(6)], edges);
    const after = model([node(1, { metadata: { event: 'v2' } }), node(2), node(3), node(5, { label: 'Renamed' }), node(6)], edges);
    const journeyId = id(1010);
    const testId = id(1020);
    const rules = registry({
      contracts: [{ ...contractData(2), kind: 'FORBIDDEN_DEPENDENCY', source: id(99), target: id(4) }],
      journeys: [{ id: id(1012), name: 'Unmatched', steps: [id(6)] }, { id: journeyId, name: 'Order', steps: [3, 6, 3, 4, 99, 5, 1].map(id) }],
      tests: [
        { id: id(1022), name: 'Unmatched test', componentIds: [id(5), id(6)], journeyIds: [id(1012)] },
        { id: id(1021), name: 'Missing only', componentIds: [id(99)], journeyIds: [] },
        { id: testId, name: 'Relevant test', componentIds: [6, 4, 3, 1, 5].map(id), journeyIds: [id(1012), journeyId] },
      ],
    });
    const report = analyze(before, after, rules, binding);
    expect(report.journeys).toEqual([{ journeyId, matches: [
      { stepIndex: 0, changeIndices: [], impactIndices: [1, 3], missing: false },
      { stepIndex: 2, changeIndices: [], impactIndices: [1, 3], missing: false },
      { stepIndex: 3, changeIndices: [1], impactIndices: [], missing: true },
      { stepIndex: 4, changeIndices: [], impactIndices: [], missing: true },
      { stepIndex: 6, changeIndices: [0], impactIndices: [], missing: false },
    ] }]);
    expect(report.findings.map(({ registrationId, severity, nodeIds, changeIndex }) => [registrationId, severity, nodeIds, changeIndex])).toEqual([
      [id(1002), 'WARN', [id(4), id(99)], 1], [journeyId, 'WARN', [id(4), id(99)], 1],
      [testId, 'WARN', [id(4)], 1], [id(1021), 'WARN', [id(99)], null],
    ]);
    expect(report.regressions).toEqual([{ testId, componentIds: [1, 3, 4].map(id), journeyIds: [journeyId] }]);
    expect(report.blueprint).toEqual([
      { ruleId: 'CHANGE.EVENT_SCHEMA_CHANGE', action: 'Subscriber deserialization and replay', changeIndex: 0, findingIndex: null, testId: null },
      { ruleId: 'CHANGE.REMOVE_COMPONENT', action: 'Wiring and replacement dependencies', changeIndex: 1, findingIndex: null, testId: null },
      { ruleId: 'CHANGE.LABEL_CHANGE', action: 'Display references only', changeIndex: 2, findingIndex: null, testId: null },
      ...report.findings.map((finding, findingIndex) => ({ ruleId: finding.ruleId, action: finding.action, changeIndex: null, findingIndex, testId: null })),
      { ruleId: 'REGRESSION.RUN', action: `Run registered test ${testId}.`, changeIndex: null, findingIndex: null, testId },
    ]);
    const permuted = (input: Graph) => model([...input.nodes].reverse(), [...input.edges].reverse());
    const reverseRules = registry({
      contracts: [...rules.contracts].reverse(), journeys: [...rules.journeys].reverse(),
      tests: [...rules.tests].reverse().map(test => ({ ...test, componentIds: [...test.componentIds].reverse(), journeyIds: [...test.journeyIds].reverse() })),
    });
    expect(JSON.stringify(analyze(permuted(before), permuted(after), reverseRules, binding))).toBe(JSON.stringify(report));
  });

  it('handles the 64-node, 128-edge limit without mutating inputs or emitting invalid hop orientation', () => {
    const nodes = Array.from({ length: 64 }, (_, index) => node(index + 1));
    const edges = nodes.flatMap((_, index) => [edge(index, index + 1, (index + 1) % 64 + 1, 'SYNC_API'), edge(index + 64, index + 1, index + 1, 'AUTH')]);
    const before = graph.parse(model(nodes, edges));
    const after = graph.parse(model([node(1, { metadata: { api: 'updated' } }), ...nodes.slice(1)], edges));
    const original = JSON.stringify([before, after]);
    const rules = registry({ contracts: [{ ...contractData(1), kind: 'NO_CYCLES' }] });
    const report = analyze(before, after, rules, binding);
    expect(JSON.stringify([before, after])).toBe(original);
    expect(report.impacts).toHaveLength(128);
    expect(report.impacts[0].edgeIds).toHaveLength(64);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0].edgeIds).toHaveLength(64);
    const byId = new Map(edges.map(entry => [entry.id, entry]));
    for (const impact of report.impacts) {
      expect(impact.nodeIds).toHaveLength(impact.edgeIds.length + 1);
      for (const [index, edgeId] of impact.edgeIds.entries()) {
        expect(byId.get(edgeId)).toMatchObject({
          source: impact.nodeIds[index + 1], target: impact.nodeIds[index], type: impact.types[index],
        });
      }
    }
  });

  it('accepts empty graphs and registry with no derived evidence', () => {
    expect(analyze(empty, empty, registry(), binding)).toEqual({ binding, changes: [], impacts: [], findings: [], journeys: [], regressions: [], blueprint: [] });
  });
});
it('selects required SYNC_API witnesses before optional shortcuts and breaks required ties by edge ID', () => {
  const nodes = [node(1), node(2), node(3), node(4)];
  const before = model(nodes, [
    edge(5, 4, 1, 'SYNC_API', { optional: true }),
    edge(2, 2, 1, 'SYNC_API'),
    edge(3, 4, 2, 'SYNC_API'),
    edge(1, 3, 1, 'SYNC_API'),
    edge(4, 4, 3, 'SYNC_API'),
  ]);
  const after = model([node(1, { metadata: { api: 'v2' } }), ...nodes.slice(1)], before.edges);
  for (const side of ['BASE', 'CANDIDATE']) {
    const witness = analyze(before, after, registry(), binding).impacts.find(i => i.side === side && i.componentId === id(4));
    expect(witness).toMatchObject({ edgeIds: [id(101), id(104)], distance: 'INDIRECT', optional: false });
  }
});
