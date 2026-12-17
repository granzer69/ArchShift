import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import mongoose, { Schema } from 'mongoose'
import { z } from 'zod'
import {
  contract, contractKinds, edgeTypes, fields, graph, id, journey, kinds, label, regression,
  type Contract, type Graph, type Project, type Proposal, type Version,
} from '../../packages/shared/index.ts'
import { diff } from '../../packages/engine/index.ts'
import { fail } from './errors.ts'

export const OWNER = 'local'
export const ENGINE_VERSION = 1
export const MAX_PROPOSALS = 64
const MAX_VERSIONS = 65
const MAX_PROJECT_BYTES = 8 * 1024 * 1024
const MAX_GRAPH_BYTES = 64 * 1024
export const registryLimits = { contracts: 16, journeys: 16, tests: 32 }

export type StoredProposal = Omit<Proposal, 'createdAt' | 'updatedAt'> & { createdAt: Date; updatedAt: Date }
export type StoredVersion = Omit<Version, 'createdAt'> & { createdAt: Date }
export type StoredProject = Omit<Project, 'proposals' | 'versions' | 'createdAt' | 'updatedAt'> & {
  proposals: StoredProposal[]; versions: StoredVersion[]; createdAt: Date; updatedAt: Date
}

const statuses = ['DRAFT', 'ANALYSED', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'MERGED'] as const
const sub = (definition: mongoose.SchemaDefinition) => new Schema(definition, { _id: false, strict: 'throw' })
const required = <T>(type: T) => ({ type, required: true })
const list = <T>(type: T) => ({ type: [type], required: true, default: undefined })
const oneOf = (values: readonly string[]) => ({ type: String, enum: values, required: true })
const position = sub({ x: required(Number), y: required(Number) })
const metadata = sub(Object.fromEntries(fields.map(field => [field, String])))
const node = sub({ id: required(String), kind: oneOf(kinds), label: required(String), position: required(position), metadata: required(metadata) })
const edge = sub({ id: required(String), source: required(String), target: required(String), type: oneOf(edgeTypes), optional: required(Boolean), sensitive: required(Boolean) })
const architecture = sub({ nodes: list(node), edges: list(edge) })
const rule = sub({ id: required(String), name: required(String), severity: oneOf(['BLOCK', 'WARN']), kind: oneOf(contractKinds), source: String, target: String, type: { type: String, enum: edgeTypes } })
const journeyDocument = sub({ id: required(String), name: required(String), steps: list(String) })
const testDocument = sub({ id: required(String), name: required(String), componentIds: list(String), journeyIds: list(String) })
const bindingDocument = sub({ baseVersion: required(Number), rulesRevision: required(Number), proposalRevision: required(Number), engineVersion: required(Number) })
const proposalDocument = sub({
  id: required(String), title: required(String), baseVersion: required(Number), rulesRevision: required(Number), candidate: required(architecture),
  revision: required(Number), status: oneOf(statuses), analysis: bindingDocument, approval: bindingDocument, feedback: String, createdAt: required(Date), updatedAt: required(Date),
})
const versionDocument = sub({ version: required(Number), snapshot: required(architecture), proposalId: String, createdAt: required(Date) })
const projectDocument = new Schema<StoredProject>({
  _id: required(String), ownerId: required(String), name: required(String), revision: required(Number), currentVersion: required(Number), rulesRevision: required(Number),
  baseline: required(architecture), contracts: list(rule), journeys: list(journeyDocument), tests: list(testDocument), proposals: list(proposalDocument), versions: list(versionDocument),
  createdAt: required(Date), updatedAt: required(Date),
}, { strict: 'throw', versionKey: false, minimize: false, collection: 'projects' })
projectDocument.index({ ownerId: 1, updatedAt: -1, _id: 1 })
const projectsModel = mongoose.model<StoredProject>('Project', projectDocument)

const count = z.int().nonnegative()
const positive = count.min(1)
const binding = z.strictObject({ baseVersion: positive, rulesRevision: count, proposalRevision: positive, engineVersion: positive })
const versionShape = z.strictObject({ version: positive, snapshot: graph, proposalId: id.nullable(), createdAt: z.date() })
const proposalShape = z.strictObject({
  id, title: label(), baseVersion: positive, rulesRevision: count, candidate: graph, revision: positive, status: z.enum(statuses),
  analysis: binding.nullable(), approval: binding.nullable(), feedback: label(500).nullable(), createdAt: z.date(), updatedAt: z.date(),
})
const storedContract = z.custom<Contract>(value => {
  const parsed = z.looseObject({ id }).safeParse(value)
  if (!parsed.success) return false
  const { id: _id, ...rest } = parsed.data
  const rule = contract.safeParse(rest)
  return rule.success && isDeepStrictEqual(rest, rule.data)
})
const projectShape = z.strictObject({
  _id: id, ownerId: z.literal(OWNER), name: label(), revision: positive, currentVersion: count, rulesRevision: count, baseline: graph,
  contracts: z.array(storedContract).max(registryLimits.contracts),
  journeys: z.array(journey.extend({ id })).max(registryLimits.journeys), tests: z.array(regression.extend({ id })).max(registryLimits.tests),
  proposals: z.array(proposalShape).max(MAX_PROPOSALS), versions: z.array(versionShape).max(MAX_VERSIONS), createdAt: z.date(), updatedAt: z.date(),
})

export function parseGraph(input: unknown): Graph {
  const value = graph.parse(input)
  for (const { position } of value.nodes) {
    position.x += 0
    position.y += 0
  }
  if (mongoose.mongo.BSON.calculateObjectSize(value) > MAX_GRAPH_BYTES) fail(413, 'PAYLOAD_TOO_LARGE')
  return value
}

export function nextCounter(value: number): number {
  if (value >= Number.MAX_SAFE_INTEGER) fail(409, 'CAPACITY_EXCEEDED')
  return value + 1
}

function identities(graph: Graph) {
  return new Map([
    ...graph.nodes.map(({ id }) => [id, 'node'] as const),
    ...graph.edges.map(({ id }) => [id, 'edge'] as const),
  ])
}

function validIdentity(candidate: Graph, base: Graph, earlier: StoredVersion[]) {
  const stable = identities(base)
  const retired = new Set(earlier.flatMap(({ snapshot }) => [...identities(snapshot).keys()]))
  return [...identities(candidate)].every(([id, kind]) => stable.has(id) ? stable.get(id) === kind : !retired.has(id))
}

export function checkIdentity(candidate: Graph, base: Graph, earlier: StoredVersion[] = []) {
  if (!validIdentity(candidate, base, earlier)) fail(400, 'INVALID_INPUT', 'A component or dependency ID cannot change entity type or reuse a retired identity.')
}

export function registeredNodes(project: StoredProject) {
  return [
    ...project.contracts.flatMap(rule => 'source' in rule ? [rule.source, rule.target] : []),
    ...project.journeys.flatMap(journey => journey.steps),
    ...project.tests.flatMap(test => test.componentIds),
  ]
}

function checkAggregate(project: StoredProject) {
  // Validate the full stored contract without permitting Zod defaults or transforms to hide bad state.
  const parsed = projectShape.safeParse(project)
  if (!parsed.success || !isDeepStrictEqual(parsed.data, project)) fail(500, 'INTERNAL_ERROR')
  const { baseline, versions, proposals, rulesRevision, currentVersion } = project
  const assert = (condition: unknown) => { if (!condition) fail(500, 'INTERNAL_ERROR') }
  const distinct = (values: string[]) => values.length === new Set(values).size
  assert(distinct([...project.contracts, ...project.journeys, ...project.tests].map(row => row.id)))
  assert(distinct(proposals.map(proposal => proposal.id)))
  assert(currentVersion === versions.length)
  const journeys = new Set(project.journeys.map(journey => journey.id))
  assert(project.tests.every(test => test.journeyIds.every(id => journeys.has(id))))
  if (!currentVersion) {
    const nodes = new Set(baseline.nodes.map(node => node.id))
    assert(registeredNodes(project).every(id => nodes.has(id)))
  } else {
    assert(diff(versions[currentVersion - 1].snapshot, baseline).length === 0)
  }
  for (const [index, version] of versions.entries()) {
    assert(version.version === index + 1)
    if (!index) {
      assert(version.proposalId === null)
    } else {
      const proposal = proposals.find(row => row.id === version.proposalId)
      assert(proposal?.status === 'MERGED' && proposal.baseVersion === index && diff(proposal.candidate, version.snapshot).length === 0)
    }
  }
  for (const proposal of proposals) {
    const { analysis, approval, baseVersion, revision, status } = proposal
    const base = versions[baseVersion - 1]
    assert(base && proposal.rulesRevision <= rulesRevision && validIdentity(proposal.candidate, base.snapshot, versions.slice(0, baseVersion - 1)))
    const needsAnalysis = ['ANALYSED', 'IN_REVIEW', 'APPROVED', 'MERGED'].includes(status)
    assert(!!analysis === needsAnalysis && !!approval === (status === 'APPROVED' || status === 'MERGED'))
    if (analysis) assert(analysis.baseVersion === baseVersion && analysis.rulesRevision === proposal.rulesRevision && analysis.proposalRevision === revision)
    if (approval) assert(isDeepStrictEqual(analysis, approval))
    if (status === 'CHANGES_REQUESTED') assert(proposal.feedback !== null)
    if (status === 'MERGED') assert(versions[baseVersion]?.proposalId === proposal.id)
  }
}

async function persisted(project: StoredProject) {
  checkAggregate(project)
  const document = new projectsModel(project)
  await document.validate()
  const value = document.toObject<StoredProject>()
  if (!isDeepStrictEqual(value, project)) fail(500, 'INTERNAL_ERROR')
  if (mongoose.mongo.BSON.calculateObjectSize(value, { ignoreUndefined: false }) > MAX_PROJECT_BYTES) fail(409, 'CAPACITY_EXCEEDED')
  return value
}

const writeConcern = { w: 1, j: true } as const
function collection() {
  const db = mongoose.connection.db
  if (!db || mongoose.connection.readyState !== 1) fail(503, 'STORAGE_UNAVAILABLE')
  return db.collection<StoredProject>(projectsModel.collection.name)
}

export function listProjects() {
  // List summaries use an explicit projection to avoid pulling all embedded history into memory.
  return projectsModel.find({ ownerId: OWNER }).select({ name: 1, revision: 1, currentVersion: 1, rulesRevision: 1, createdAt: 1, updatedAt: 1 }).sort({ updatedAt: -1, _id: 1 }).lean().exec()
}

export async function loadProject(projectId: string): Promise<StoredProject> {
  const found = await projectsModel.findOne({ ownerId: OWNER, _id: projectId }).lean().exec()
  if (!found) fail(404, 'NOT_FOUND')
  return found
}

export async function createProject(name: string) {
  const now = new Date()
  const value: StoredProject = {
    _id: randomUUID(), ownerId: OWNER, name, revision: 1, currentVersion: 0, rulesRevision: 0,
    baseline: { nodes: [], edges: [] }, contracts: [], journeys: [], tests: [], proposals: [], versions: [],
    createdAt: now, updatedAt: now,
  }
  const result = await collection().insertOne(await persisted(value), { writeConcern })
  if (!result.acknowledged) fail(503, 'STORAGE_UNAVAILABLE')
  return value
}

export async function replaceProject(project: StoredProject, expected: number, approved?: StoredProposal) {
  const filter = { _id: project._id, ownerId: OWNER, revision: expected }
  const match = approved ? {
    ...filter, currentVersion: approved.baseVersion, rulesRevision: approved.rulesRevision,
    proposals: { $elemMatch: { id: approved.id, revision: approved.revision, status: 'APPROVED' } },
  } : filter
  const result = await collection().replaceOne(match, await persisted(project), { writeConcern, upsert: false })
  if (!result.acknowledged) fail(503, 'STORAGE_UNAVAILABLE')
  if (result.matchedCount !== 1) fail(412, 'REVISION_CONFLICT')
}

export async function removeProject(projectId: string, expected: number) {
  const result = await collection().deleteOne({ _id: projectId, ownerId: OWNER, revision: expected }, { writeConcern })
  if (!result.acknowledged) fail(503, 'STORAGE_UNAVAILABLE')
  if (result.deletedCount !== 1) fail(412, 'REVISION_CONFLICT')
}
