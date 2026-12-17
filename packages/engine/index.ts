import type { Binding, Graph, Registry, Report } from '../shared/index.ts';
import { compareGraphs, suggestedCheck } from './diff.ts';
import { findFindings } from './findings.ts';
import { append, indexGraph, ordinal } from './graph.ts';
import { findImpacts } from './impact.ts';

export { diff } from './diff.ts';

export function analyze(base: Graph, candidate: Graph, registry: Registry, binding: Binding): Report {
  const baseIndex = indexGraph(base);
  const candidateIndex = indexGraph(candidate);
  const changes = compareGraphs(baseIndex, candidateIndex);
  const impacts = findImpacts(changes, baseIndex, candidateIndex);
  const findings = findFindings(changes, baseIndex, candidateIndex, registry);

  const changesByComponent = new Map<string, number[]>();
  const impactsByComponent = new Map<string, number[]>();
  for (const [index, change] of changes.entries()) {
    if (change.entity === 'NODE' && change.kind !== 'LABEL_CHANGE') append(changesByComponent, change.id, index);
  }
  for (const [index, impact] of impacts.entries()) append(impactsByComponent, impact.componentId, index);

  const journeys: Report['journeys'] = [];
  for (const journey of [...registry.journeys].sort((left, right) => ordinal(left.id, right.id))) {
    const matches: Report['journeys'][number]['matches'] = [];
    for (const [stepIndex, id] of journey.steps.entries()) {
      const changeIndices = changesByComponent.get(id) ?? [];
      const impactIndices = impactsByComponent.get(id) ?? [];
      const missing = !candidateIndex.nodes.has(id);
      if (missing || changeIndices.length || impactIndices.length) {
        matches.push({ stepIndex, changeIndices: [...changeIndices], impactIndices: [...impactIndices], missing });
      }
    }
    if (matches.length) journeys.push({ journeyId: journey.id, matches });
  }

  const matchedJourneys = new Set(journeys.map(journey => journey.journeyId));
  const regressions: Report['regressions'] = [];
  for (const test of [...registry.tests].sort((left, right) => ordinal(left.id, right.id))) {
    const componentIds = test.componentIds.filter(id => changesByComponent.has(id) || impactsByComponent.has(id)).sort(ordinal);
    const journeyIds = test.journeyIds.filter(id => matchedJourneys.has(id)).sort(ordinal);
    if (componentIds.length || journeyIds.length) regressions.push({ testId: test.id, componentIds, journeyIds });
  }

  const blueprint: Report['blueprint'] = [
    ...changes.map((change, changeIndex) => ({
      ruleId: `CHANGE.${change.kind}`, action: suggestedCheck[change.kind], changeIndex, findingIndex: null, testId: null,
    })),
    ...findings.map((finding, findingIndex) => ({
      ruleId: finding.ruleId, action: finding.action, changeIndex: null, findingIndex, testId: null,
    })),
    ...regressions.map(({ testId }) => ({
      ruleId: 'REGRESSION.RUN', action: `Run registered test ${testId}.`, changeIndex: null, findingIndex: null, testId,
    })),
  ];

  return { binding: { ...binding }, changes, impacts, findings, journeys, regressions, blueprint };
}
