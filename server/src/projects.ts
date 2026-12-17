import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import {
  byId, contract, id, journey, label, regression,
  type Binding, type Graph, type Report,
} from '../../packages/shared/index.ts'
import { analyze, diff } from '../../packages/engine/index.ts'
import { fail } from './errors.ts'
import {
  checkIdentity, createProject, ENGINE_VERSION, listProjects, loadProject, MAX_PROPOSALS, nextCounter,
  parseGraph, registeredNodes, registryLimits, removeProject, replaceProject,
  type StoredProject, type StoredProposal, type StoredVersion,
} from './projects-store.ts'

export const projects = Router({ caseSensitive: true, strict: true })
const p = '/:projectId'
const q = p + '/proposals/:proposalId'
const nameInput = z.strictObject({ name: label() })
const titleInput = z.strictObject({ title: label() })
const feedbackInput = z.strictObject({ feedback: label(500) })
const candidateInput = z.strictObject({ candidate: z.unknown() })
const command = z.strictObject({})

function summary({ _id, name, revision, currentVersion, rulesRevision, createdAt, updatedAt }: Pick<StoredProject, '_id'|'name'|'revision'|'currentVersion'|'rulesRevision'|'createdAt'|'updatedAt'>) {
  return { id: _id, name, revision, currentVersion, rulesRevision, createdAt, updatedAt }
}

function respond(res: Response, project: StoredProject, body: unknown, status = 200) {
  res.set('ETag', `"${project.revision}"`)
  if (status === 204) res.status(status).end()
  else res.status(status).json(body)
}

function versionInfo({ version, proposalId, createdAt }: StoredVersion) {
  return { version, proposalId, createdAt }
}

function stale(project: StoredProject, proposal: Pick<StoredProposal, 'status' | 'baseVersion' | 'rulesRevision'>) {
  return proposal.status !== 'MERGED' && (proposal.baseVersion !== project.currentVersion || proposal.rulesRevision !== project.rulesRevision)
}

function proposalView(project: StoredProject, proposal: StoredProposal) {
  return { ...proposal, stale: stale(project, proposal) }
}

function proposalFor(project: StoredProject, proposalId: unknown) {
  const key = id.parse(proposalId)
  const found = project.proposals.find(proposal => proposal.id === key)
  if (!found) fail(404, 'NOT_FOUND')
  return found
}

function checkRevision(req: Request, project: StoredProject) {
  const values = req.headersDistinct['if-match']
  if (!values) fail(428, 'REVISION_REQUIRED')
  const match = values.length === 1 && /^"([1-9][0-9]*)"$/.exec(values[0])
  const revision = match ? Number(match[1]) : NaN
  if (!Number.isSafeInteger(revision)) fail(400, 'INVALID_INPUT', 'If-Match must be one strong project revision tag.')
  if (revision !== project.revision) fail(412, 'REVISION_CONFLICT')
  return revision
}

type Reader = (project: StoredProject, req: Request) => unknown
function read(path: string, reader: Reader) {
  projects.get(path, async (req, res) => {
    const project = await loadProject(id.parse(req.params.projectId))
    respond(res, project, reader(project, req))
  })
}

type Writer = (project: StoredProject, req: Request, now: Date) => unknown
function write(method: 'post' | 'put' | 'patch' | 'delete', path: string, writer: Writer, { status = 200, merge = false } = {}) {
  projects[method](path, async (req, res) => {
    const before = await loadProject(id.parse(req.params.projectId))
    const expected = checkRevision(req, before)
    const project = structuredClone(before)
    const now = new Date()
    const body = writer(project, req, now)
    project.revision = nextCounter(expected)
    project.updatedAt = now
    const approved = merge ? proposalFor(before, req.params.proposalId) : undefined
    await replaceProject(project, expected, approved)
    respond(res, project, body, status)
  })
}

projects.get('/', async (_req, res) => res.json((await listProjects()).map(summary)))
projects.post('/', async (req, res) => {
  const project = await createProject(nameInput.parse(req.body).name)
  respond(res, project, summary(project), 201)
})

read(p, summary)
write('patch', p, (project, req, now) => {
  project.name = nameInput.parse(req.body).name
  return summary({ ...project, revision: nextCounter(project.revision), updatedAt: now })
})
projects.delete(p, async (req, res) => {
  const project = await loadProject(id.parse(req.params.projectId))
  await removeProject(project._id, checkRevision(req, project))
  res.status(204).end()
})

read(p + '/architecture', project => project.baseline)
write('put', p + '/architecture', (project, req) => {
  const proposed = parseGraph(req.body)
  if (isDeepStrictEqual(proposed, project.baseline)) fail(409, 'NO_CHANGE')
  if (project.currentVersion && diff(project.baseline, proposed).length) fail(409, 'BASELINE_LOCKED')
  checkIdentity(proposed, project.baseline)
  if (!project.currentVersion) {
    const nodes = new Set(proposed.nodes.map(node => node.id))
    if (registeredNodes(project).some(id => !nodes.has(id))) fail(409, 'IN_USE')
  }
  project.baseline = proposed
  return proposed
})

read(p + '/versions', project => [...project.versions].reverse().map(versionInfo))
read(p + '/versions/:version', (project, req) => {
  const raw = req.params.version
  if (typeof raw !== 'string' || !/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(Number(raw))) fail(400, 'INVALID_INPUT')
  const version = project.versions[Number(raw) - 1]
  if (!version) fail(404, 'NOT_FOUND')
  return version
})

function checkComponentRefs(project: StoredProject, references: string[]) {
  const nodes = new Set(project.baseline.nodes.map(node => node.id))
  if (references.some(nodeId => !nodes.has(nodeId))) fail(400, 'INVALID_INPUT', 'A referenced component is missing from the baseline.')
}

function registryRoutes<Row extends { id: string }>(
  name: keyof typeof registryLimits,
  rows: (project: StoredProject) => Row[],
  parse: (body: unknown, key: string, project: StoredProject) => Row,
  guardDelete?: (project: StoredProject, key: string) => void,
) {
  const path = p + '/' + name
  const itemPath = path + '/:id'
  function rowIndex(project: StoredProject, key: unknown) {
    const validId = id.parse(key)
    const index = rows(project).findIndex(row => row.id === validId)
    if (index < 0) fail(404, 'NOT_FOUND')
    return index
  }
  read(path, project => rows(project))
  read(itemPath, (project, req) => rows(project)[rowIndex(project, req.params.id)])
  write('post', path, (project, req) => {
    const row = parse(req.body, randomUUID(), project)
    const entries = rows(project)
    if (entries.length >= registryLimits[name]) fail(409, 'CAPACITY_EXCEEDED')
    entries.push(row)
    entries.sort(byId)
    project.rulesRevision = nextCounter(project.rulesRevision)
    return row
  }, { status: 201 })
  write('put', itemPath, (project, req) => {
    const index = rowIndex(project, req.params.id)
    const entries = rows(project)
    const row = parse(req.body, entries[index].id, project)
    if (isDeepStrictEqual(row, entries[index])) fail(409, 'NO_CHANGE')
    entries[index] = row
    project.rulesRevision = nextCounter(project.rulesRevision)
    return row
  })
  write('delete', itemPath, (project, req) => {
    const index = rowIndex(project, req.params.id)
    const entries = rows(project)
    guardDelete?.(project, entries[index].id)
    entries.splice(index, 1)
    project.rulesRevision = nextCounter(project.rulesRevision)
  }, { status: 204 })
}

registryRoutes('contracts', project => project.contracts, (body, id, project) => {
  const rule = contract.parse(body)
  if ('source' in rule) checkComponentRefs(project, [rule.source, rule.target])
  return { ...rule, id }
})
registryRoutes('journeys', project => project.journeys, (body, id, project) => {
  const entry = journey.parse(body)
  checkComponentRefs(project, entry.steps)
  return { ...entry, id }
}, (project, id) => {
  if (project.tests.some(test => test.journeyIds.includes(id))) fail(409, 'IN_USE')
})
registryRoutes('tests', project => project.tests, (body, id, project) => {
  const entry = regression.parse(body)
  checkComponentRefs(project, entry.componentIds)
  const journeys = new Set(project.journeys.map(journey => journey.id))
  if (entry.journeyIds.some(journeyId => !journeys.has(journeyId))) fail(400, 'INVALID_INPUT', 'A referenced journey is missing from the project.')
  return { ...entry, id }
})

read(p + '/proposals', project => [...project.proposals]
  .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || byId(a, b))
  .map(({ candidate: _candidate, ...proposal }) => ({ ...proposal, stale: stale(project, proposal) })))

write('post', p + '/proposals', (project, req, now) => {
  const { title } = titleInput.parse(req.body)
  if (project.proposals.length >= MAX_PROPOSALS) fail(409, 'CAPACITY_EXCEEDED')
  if (!project.currentVersion) {
    project.currentVersion = 1
    project.versions.push({ version: 1, snapshot: structuredClone(project.baseline), proposalId: null, createdAt: now })
  }
  const proposal: StoredProposal = {
    id: randomUUID(), title, baseVersion: project.currentVersion, rulesRevision: project.rulesRevision,
    candidate: structuredClone(project.baseline), revision: 1, status: 'DRAFT', analysis: null, approval: null, feedback: null,
    createdAt: now, updatedAt: now,
  }
  project.proposals.push(proposal)
  return proposalView(project, proposal)
}, { status: 201 })

read(q, (project, req) => proposalView(project, proposalFor(project, req.params.proposalId)))

function openProposal(project: StoredProject, req: Request) {
  const proposal = proposalFor(project, req.params.proposalId)
  if (proposal.status === 'MERGED') fail(409, 'INVALID_TRANSITION')
  if (stale(project, proposal)) fail(409, 'STALE_PROPOSAL')
  return proposal
}

function binding(proposal: StoredProposal): Binding {
  return { baseVersion: proposal.baseVersion, rulesRevision: proposal.rulesRevision, proposalRevision: proposal.revision, engineVersion: ENGINE_VERSION }
}

function currentAnalysis(proposal: StoredProposal) {
  if (!isDeepStrictEqual(proposal.analysis, binding(proposal))) fail(409, 'ANALYSIS_OUTDATED')
}

function checkStatus(proposal: StoredProposal, status: StoredProposal['status']) {
  if (proposal.status !== status) fail(409, 'INVALID_TRANSITION')
}

function baseGraph(project: StoredProject, proposal: StoredProposal) {
  const version = project.versions[proposal.baseVersion - 1]
  if (!version) fail(500, 'INTERNAL_ERROR')
  return version.snapshot
}

function reportFor(project: StoredProject, proposal: StoredProposal) {
  return analyze(baseGraph(project, proposal), proposal.candidate, project, binding(proposal))
}

function requireDiff(changes: Report['changes']) {
  if (!changes.length) fail(409, 'INVALID_TRANSITION', 'Review requires an architectural change.')
}

function requireUnblocked(report: Report) {
  requireDiff(report.changes)
  if (report.findings.some(finding => finding.severity === 'BLOCK')) fail(409, 'BLOCKED')
}

write('put', q, (project, req, now) => {
  const candidate = parseGraph(candidateInput.parse(req.body).candidate)
  const proposal = openProposal(project, req)
  const base = baseGraph(project, proposal)
  checkIdentity(candidate, base, project.versions.slice(0, proposal.baseVersion - 1))
  checkIdentity(candidate, proposal.candidate)
  if (isDeepStrictEqual(candidate, proposal.candidate)) fail(409, 'NO_CHANGE')
  if (diff(proposal.candidate, candidate).length) {
    proposal.revision = nextCounter(proposal.revision)
    proposal.analysis = null
    proposal.approval = null
    proposal.status = 'DRAFT'
  }
  proposal.candidate = candidate
  proposal.updatedAt = now
  return proposalView(project, proposal)
})

write('post', q + '/analyze', (project, req, now) => {
  command.parse(req.body)
  const proposal = openProposal(project, req)
  const outdated = proposal.analysis && proposal.analysis.engineVersion !== ENGINE_VERSION
  const reviewed = proposal.status === 'IN_REVIEW' || proposal.status === 'APPROVED'
  if (proposal.status !== 'DRAFT' && proposal.status !== 'ANALYSED' && !(outdated && reviewed)) fail(409, 'INVALID_TRANSITION')
  const report = reportFor(project, proposal)
  proposal.analysis = report.binding
  proposal.approval = null
  proposal.status = 'ANALYSED'
  proposal.updatedAt = now
  return { proposal: proposalView(project, proposal), report }
})

read(q + '/analysis', (project, req) => {
  const proposal = openProposal(project, req)
  currentAnalysis(proposal)
  return reportFor(project, proposal)
})

function reviewTransition(route: string, transition: (project: StoredProject, proposal: StoredProposal, body: unknown) => void) {
  write('post', q + route, (project, req, now) => {
    const proposal = openProposal(project, req)
    transition(project, proposal, req.body)
    proposal.updatedAt = now
    return proposalView(project, proposal)
  })
}

reviewTransition('/review', (project, proposal, body) => {
  command.parse(body)
  checkStatus(proposal, 'ANALYSED')
  currentAnalysis(proposal)
  requireDiff(diff(baseGraph(project, proposal), proposal.candidate))
  proposal.status = 'IN_REVIEW'
  proposal.feedback = null
})

reviewTransition('/request-changes', (_project, proposal, body) => {
  const { feedback } = feedbackInput.parse(body)
  checkStatus(proposal, 'IN_REVIEW')
  proposal.status = 'CHANGES_REQUESTED'
  proposal.feedback = feedback
  proposal.analysis = null
  proposal.approval = null
})

reviewTransition('/approve', (project, proposal, body) => {
  command.parse(body)
  checkStatus(proposal, 'IN_REVIEW')
  currentAnalysis(proposal)
  requireUnblocked(reportFor(project, proposal))
  proposal.approval = binding(proposal)
  proposal.status = 'APPROVED'
})

write('post', q + '/merge', (project, req, now) => {
  command.parse(req.body)
  const proposal = openProposal(project, req)
  checkStatus(proposal, 'APPROVED')
  currentAnalysis(proposal)
  if (!isDeepStrictEqual(proposal.approval, binding(proposal))) fail(409, 'ANALYSIS_OUTDATED')
  requireUnblocked(reportFor(project, proposal))

  const positions = new Map(project.baseline.nodes.map(({ id, position }) => [id, position]))
  const snapshot: Graph = structuredClone(proposal.candidate)
  for (const node of snapshot.nodes) node.position = { ...(positions.get(node.id) ?? node.position) }
  // Live positions can make a frozen snapshot differ in BSON size from the submitted candidate.
  const frozen = parseGraph(snapshot)
  const version = { version: nextCounter(project.currentVersion), snapshot: frozen, proposalId: proposal.id, createdAt: now }
  project.currentVersion = version.version
  project.baseline = structuredClone(frozen)
  project.versions.push(version)
  proposal.status = 'MERGED'
  proposal.updatedAt = now
  return { proposal: proposalView(project, proposal), version: versionInfo(version) }
}, { merge: true })
