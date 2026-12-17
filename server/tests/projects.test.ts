import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import supertest from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.ts'
import type { StoredProject } from '../src/projects-store.ts'
import { fields, type Component, type Graph } from '../../packages/shared/index.ts'

const token = 'a'.repeat(64)
const host = '127.0.0.1:3000'
const client = supertest(createApp(token))
const headers = { Host: host, Authorization: `Bearer ${token}` }
const api = '/api/projects'
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'
const request = (method: Method, path: string, revision?: string) => {
  const operation = client[method](path).set(headers)
  return revision ? operation.set('If-Match', revision) : operation
}
let mongo: MongoMemoryServer
const documents = () => mongoose.connection.db!.collection<StoredProject>('projects')

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24', downloadDir: process.cwd() + '/.cache/mongo' } })
  await mongoose.connect(mongo.getUri())
  await mongoose.model('Project').init()
}, 240_000)
afterAll(async () => {
  await mongoose.disconnect()
  await mongo?.stop()
})
beforeEach(async () => { await documents().deleteMany({}) })
afterEach(() => { vi.restoreAllMocks() })

const component = (label = 'Server', kind: Component['kind'] = 'SERVICE'): Component => ({
  id: randomUUID(), kind, label, position: { x: 0, y: 0 }, metadata: {},
})
const invalid = (code: string) => (response: supertest.Response) => {
  expect(response.body).toMatchObject({ error: { code } })
}

async function fixture(nodes = [component()], edges: Graph['edges'] = []) {
  const created = await request('post', api).send({ name: ' Demo ' }).expect(201)
  const path = `${api}/${created.body.id}`
  let tag = created.headers.etag as string
  const call = (method: Method, suffix = '', revision = tag) => request(method, path + suffix, revision)
  const change = async (method: Method, suffix: string, body: unknown, status = 200) => {
    const req = call(method, suffix)
    if (body !== undefined) req.send(body as object)
    const response = await req.expect(status)
    if (response.headers.etag) tag = response.headers.etag as string
    return response.body
  }
  const model = { nodes, edges }
  if (nodes.length || edges.length) await change('put', '/architecture', model)
  const branch = async (title = 'Branch') => {
    const proposal = await change('post', '/proposals', { title }, 201)
    return { proposal, suffix: '/proposals/' + proposal.id }
  }
  const review = async (suffix: string, candidate: Graph) => {
    await change('put', suffix, { candidate })
    await change('post', suffix + '/analyze', {})
    await change('post', suffix + '/review', {})
  }
  return { model, path, call, change, branch, review, created, tag: () => tag }
}

describe('project persistence and input validation', () => {
  it('creates, lists, renames, saves and deletes a project across independent app instances', async () => {
    const { path, call, change, created, model } = await fixture()
    expect(created.body).toMatchObject({ name: 'Demo', revision: 1, currentVersion: 0, rulesRevision: 0 })
    expect(created.headers.etag).toBe('"1"')
    const renamed = await change('patch', '', { name: 'Other' })
    expect(renamed).toMatchObject({ name: 'Other', revision: 3 })
    const restart = supertest(createApp(token))
    await restart.get(path + '/architecture').set(headers).expect('ETag', '"3"').expect(200, model)
    await request('get', api).expect(200, [renamed])
    await call('delete', '', '"2"').expect(412)
    const deleted = await call('delete').expect(204)
    expect(deleted.headers.etag).toBeUndefined()
    await call('get').expect(404)
    expect(await documents().countDocuments()).toBe(0)
  })

  it('hides foreign records and rejects invalid IDs, revision tags, bodies, host, and origin', async () => {
    const { call, path, created, tag } = await fixture([])
    const foreign = randomUUID()
    const original = await documents().findOne({ _id: created.body.id })
    await documents().insertOne({ ...original!, _id: foreign, ownerId: 'foreign' })
    await request('get', api).expect(200, [created.body])
    await request('get', api + '/' + foreign).expect(404)
    await request('patch', api + '/' + foreign, '"1"').send({ name: 'New' }).expect(404)
    await request('delete', api + '/' + foreign, '"1"').expect(404)
    await request('get', api + '/bad').expect(400)
    await request('get', path + '?revision=1').expect(400)
    await client.get(path).set('Host', host).expect(401)
    await client.get(path).set({ ...headers, Host: 'localhost:3000' }).expect(403)
    await client.get(path).set(headers).set('Origin', 'http://localhost:3000').expect(403)
    await request('patch', path).send({ name: 'New' }).expect(428)
    for (const revision of ['*', '1', 'W/"1"', '"1", "2"', '"01"', '"9007199254740992"']) {
      await call('patch', '', revision).send({ name: 'New' }).expect(400)
    }
    await call('patch').send('{"name":"Other","__proto__":{"x":true}}').set('Content-Type', 'application/json').expect(400)
    await call('patch').send({ name: 'Other', ownerId: 'local' }).expect(400)
    await call('delete').send({ name: 'Other' }).expect(400)
    await call('patch').send('{').set('Content-Type', 'application/json').expect(400)
    await call('patch').send({ name: 'a'.repeat(256 * 1024) }).expect(413)
    await request('post', api).send('text').expect(415)
    await call('get').expect('ETag', tag()).expect(200, created.body)
  })

  it('validates graph identities, edge normalization and the exact stored shape', async () => {
    const a = component()
    const b = component('Client', 'FRONTEND')
    const { call, change, created } = await fixture([a, b])
    const edge = { id: randomUUID(), source: b.id, target: a.id, type: 'SYNC_API' }
    await call('put', '/architecture').send({ nodes: [a, a], edges: [] }).expect(400)
    await call('put', '/architecture').send({ nodes: [a, b], edges: [{ ...edge, target: randomUUID() }] }).expect(400)
    await call('put', '/architecture').send({ nodes: [a, b], edges: [edge, { ...edge, id: randomUUID() }] }).expect(400)
    await call('put', '/architecture').send({ nodes: [b], edges: [{ ...edge, id: a.id, target: b.id }] }).expect(400)
    const expected = await change('put', '/architecture', { nodes: [a, b], edges: [edge] })
    expect(expected.edges).toEqual([{ ...edge, optional: false, sensitive: false }])
    await call('put', '/architecture').send({ nodes: [b, a], edges: [edge] }).expect(409).expect(invalid('NO_CHANGE'))
    const saved = await documents().findOne({ _id: created.body.id })
    expect(saved?.baseline).toEqual(expected)
    expect(saved?.createdAt).toBeInstanceOf(Date)
    expect(saved?.ownerId).toBe('local')
    expect(await documents().indexes()).toEqual(expect.arrayContaining([expect.objectContaining({ key: { ownerId: 1, updatedAt: -1, _id: 1 } })]))
  })
})

describe('registry reference and freshness rules', () => {
  it('exercises creation, listing, replacement, lookup and deletion for each registry', async () => {
    const a = component('Service')
    const b = component('Database', 'DATABASE')
    const { call, change, branch } = await fixture([a, b])
    const ruleInput = { name: 'Access', kind: 'FORBIDDEN_DEPENDENCY', severity: 'BLOCK', source: a.id, target: b.id }
    const rule = await change('post', '/contracts', ruleInput, 201)
    const journeyInput = { name: 'Checkout', steps: [a.id, b.id, a.id] }
    const registered = await change('post', '/journeys', journeyInput, 201)
    const testInput = { name: 'Smoke', componentIds: [b.id, a.id], journeyIds: [registered.id] }
    const test = await change('post', '/tests', testInput, 201)
    await call('put', '/architecture').send({ nodes: [a], edges: [] }).expect(409).expect(invalid('IN_USE'))
    await call('delete', '/journeys/' + registered.id).expect(409).expect(invalid('IN_USE'))
    await call('post', '/contracts').send({ ...ruleInput, target: randomUUID() }).expect(400)
    await call('post', '/journeys').send({ ...journeyInput, steps: [randomUUID()] }).expect(400)
    await call('post', '/tests').send({ ...testInput, journeyIds: [randomUUID()] }).expect(400)
    await call('post', '/tests').send({ ...testInput, componentIds: [a.id, a.id] }).expect(400)
    for (const [route, row, input] of [['contracts', rule, ruleInput], ['journeys', registered, journeyInput], ['tests', test, testInput]] as const) {
      const list = '/' + route
      const key = list + '/' + row.id
      await call('get', list).expect(200, [row])
      await call('get', key).expect(200, row)
      await call('get', list + '/' + randomUUID()).expect(404)
      await call('put', key).send(input).expect(409).expect(invalid('NO_CHANGE'))
      await call('put', key).send({ ...input, id: row.id }).expect(400)
      await change('put', key, { ...input, name: 'Updated' })
    }
    const { suffix } = await branch()
    const other = await fixture([])
    await other.call('get', suffix).expect(404)
    await other.call('get', '/contracts/' + rule.id).expect(404)
    await change('delete', '/tests/' + test.id, undefined, 204)
    await change('delete', '/journeys/' + registered.id, undefined, 204)
    await change('delete', '/contracts/' + rule.id, undefined, 204)
    const stale = await call('get', suffix).expect(200)
    expect(stale.body).toMatchObject({ stale: true, rulesRevision: 6, status: 'DRAFT' })
    await call('put', suffix).send({ candidate: stale.body.candidate }).expect(409).expect(invalid('STALE_PROPOSAL'))
    await call('post', suffix + '/analyze').send({}).expect(409).expect(invalid('STALE_PROPOSAL'))
    const summary = await call('get').expect(200)
    expect(summary.body.rulesRevision).toBe(9)
  })
})

describe('proposal lifecycle and atomic history', () => {
  it('freezes once, isolates changes, requests revisions, and merges without reverting live layout', async () => {
    const node = component()
    const extra = component('Added')
    const { call, change, tag, branch, model } = await fixture([node])
    const left = await branch('Left')
    const right = await branch('Right')
    const v1 = await call('get', '/versions/1').expect(200)
    expect(v1.body).toMatchObject({ version: 1, proposalId: null, snapshot: model })
    const listing = await call('get', '/proposals').expect(200)
    expect(listing.body).toHaveLength(2)
    expect(listing.body[0]).not.toHaveProperty('candidate')
    await call('get', '/versions/01').expect(400)
    await call('get', '/versions/2').expect(404)
    await call('post', left.suffix + '/review').send({}).expect(409).expect(invalid('INVALID_TRANSITION'))
    await call('post', left.suffix + '/approve').send({}).expect(409).expect(invalid('INVALID_TRANSITION'))
    await call('post', left.suffix + '/request-changes').send({ feedback: 'Revise' }).expect(409).expect(invalid('INVALID_TRANSITION'))
    await call('post', left.suffix + '/merge').send({}).expect(409).expect(invalid('INVALID_TRANSITION'))
    await call('get', left.suffix + '/analysis').expect(409).expect(invalid('ANALYSIS_OUTDATED'))
    await change('post', left.suffix + '/analyze', {})
    await call('post', left.suffix + '/review').send({}).expect(409).expect(invalid('INVALID_TRANSITION'))
    const modified = { ...node, label: 'Changed', metadata: { api: 'v2' } }
    await call('put', '/architecture').send({ nodes: [modified], edges: [] }).expect(409).expect(invalid('BASELINE_LOCKED'))
    await call('put', left.suffix).send({ candidate: model, analysis: {} }).expect(400)
    await change('put', left.suffix, { candidate: { nodes: [modified], edges: [] } })
    const sibling = await call('get', right.suffix).expect(200)
    expect(sibling.body.candidate).toEqual(model)
    await call('get', '/architecture').expect(200, model)
    const analyzed = await change('post', left.suffix + '/analyze', {})
    await call('get', left.suffix + '/analysis').expect('ETag', tag()).expect(200, analyzed.report)
    await change('post', left.suffix + '/review', {})
    const requested = await change('post', left.suffix + '/request-changes', { feedback: ' Consider retries. ' })
    expect(requested).toMatchObject({ status: 'CHANGES_REQUESTED', feedback: 'Consider retries.', analysis: null, approval: null })
    await call('post', left.suffix + '/analyze').send({}).expect(409).expect(invalid('INVALID_TRANSITION'))
    const candidate = { nodes: [modified, extra], edges: [] }
    const edited = await change('put', left.suffix, { candidate })
    expect(edited).toMatchObject({ status: 'DRAFT', revision: 3, feedback: 'Consider retries.' })
    await change('post', left.suffix + '/analyze', {})
    const inReview = await change('post', left.suffix + '/review', {})
    expect(inReview.feedback).toBeNull()
    const approved = await change('post', left.suffix + '/approve', {})
    await call('put', left.suffix).send({ candidate: { ...candidate, nodes: [...candidate.nodes].reverse() } }).expect(409).expect(invalid('NO_CHANGE'))
    await call('get', left.suffix).expect('ETag', tag()).expect(200, approved)
    const moved = await change('put', left.suffix, { candidate: { nodes: [modified, { ...extra, position: { x: 5, y: 6 } }], edges: [] } })
    expect(moved).toMatchObject({ status: 'APPROVED', revision: approved.revision, analysis: approved.analysis, approval: approved.approval })
    const position = { x: 21, y: 31 }
    await change('put', '/architecture', { nodes: [{ ...node, position }], edges: [] })
    const mergeTag = tag()
    const merged = await change('post', left.suffix + '/merge', {})
    expect(merged.proposal).toMatchObject({ status: 'MERGED', stale: false })
    expect(merged.version).toMatchObject({ version: 2, proposalId: left.proposal.id })
    await call('get', '/versions/1').expect(200, v1.body)
    const v2 = await call('get', '/versions/2').expect(200)
    expect(v2.body.snapshot.nodes).toEqual(expect.arrayContaining([{ ...modified, position }, { ...extra, position: { x: 5, y: 6 } }]))
    const restarted = supertest(createApp(token))
    await restarted.get(`${api}/${left.proposal.id}`).set(headers).expect(404)
    const versions = await call('get', '/versions').expect(200)
    expect(versions.body.map((item: { version: number }) => item.version)).toEqual([2, 1])
    await call('post', left.suffix + '/merge', mergeTag).send({}).expect(412).expect(invalid('REVISION_CONFLICT'))
    await call('post', left.suffix + '/merge').send({}).expect(409).expect(invalid('INVALID_TRANSITION'))
    await call('get', left.suffix + '/analysis').expect(409).expect(invalid('INVALID_TRANSITION'))
    await call('post', right.suffix + '/analyze').send({}).expect(409).expect(invalid('STALE_PROPOSAL'))
  })

  it('recomputes blocking findings and invalidates approvals after an engine upgrade or policy edit', async () => {
    const node = component()
    const { call, change, branch, review, created } = await fixture([node])
    const cycleRule = { kind: 'NO_CYCLES', name: 'No cycles', severity: 'BLOCK' }
    const rule = await change('post', '/contracts', cycleRule, 201)
    const { suffix } = await branch()
    const loop = { id: randomUUID(), source: node.id, target: node.id, type: 'SYNC_API', optional: true, sensitive: false } as const
    const candidate = { nodes: [node], edges: [loop] }
    await review(suffix, candidate)
    await call('post', suffix + '/approve').send({}).expect(409).expect(invalid('BLOCKED'))
    await change('put', '/contracts/' + rule.id, { ...cycleRule, severity: 'WARN' })
    await call('post', suffix + '/approve').send({}).expect(409).expect(invalid('STALE_PROPOSAL'))
    const second = await branch('Replacement')
    await review(second.suffix, candidate)
    await change('post', second.suffix + '/approve', {})
    await documents().updateOne({ _id: created.body.id, 'proposals.id': second.proposal.id }, { $set: {
      'proposals.$.analysis.engineVersion': 2, 'proposals.$.approval.engineVersion': 2,
    } })
    await call('get', second.suffix + '/analysis').expect(409).expect(invalid('ANALYSIS_OUTDATED'))
    await call('post', second.suffix + '/merge').send({}).expect(409).expect(invalid('ANALYSIS_OUTDATED'))
    const reanalysis = await change('post', second.suffix + '/analyze', {})
    expect(reanalysis.proposal).toMatchObject({ status: 'ANALYSED', approval: null })
    expect(reanalysis.report.binding.engineVersion).toBe(1)
    await change('post', second.suffix + '/review', {})
    await change('post', second.suffix + '/approve', {})
    await change('post', '/tests', { name: 'New mapping', componentIds: [node.id], journeyIds: [] }, 201)
    await call('post', second.suffix + '/merge').send({}).expect(409).expect(invalid('STALE_PROPOSAL'))
  })

  it('leaves one winning merge and reserves identities retired in its history', async () => {
    const a = component('First')
    const b = component('Second')
    const { branch, review, change, call, path } = await fixture([a, b])
    await change('post', '/journeys', { name: 'Visits A', steps: [a.id] }, 201)
    const left = await branch('Left')
    const right = await branch('Right')
    await review(left.suffix, { nodes: [b], edges: [] })
    await review(right.suffix, { nodes: [b], edges: [] })
    await change('post', left.suffix + '/approve', {})
    await change('post', right.suffix + '/approve', {})
    const original = mongoose.mongo.Collection.prototype.replaceOne
    let arrived = 0
    let allowBoth!: () => void
    const bothReady = new Promise<void>(resolve => { allowBoth = resolve })
    const replacements = vi.spyOn(mongoose.mongo.Collection.prototype, 'replaceOne').mockImplementation(async function (this: mongoose.mongo.Collection, ...args) {
      if (++arrived === 2) allowBoth()
      await bothReady
      return original.apply(this, args)
    })
    const results = await Promise.all([call('post', left.suffix + '/merge').send({}), call('post', right.suffix + '/merge').send({})])
    expect(results.map(result => result.status).sort()).toEqual([200, 412])
    expect(replacements).toHaveBeenCalledTimes(2)
    for (const [filter] of replacements.mock.calls) {
      expect(filter).toMatchObject({ ownerId: 'local', currentVersion: 1, rulesRevision: 1, proposals: { $elemMatch: { revision: 2, status: 'APPROVED' } } })
    }
    replacements.mockRestore()
    const reloaded = await call('get', '/versions').expect(200)
    expect(reloaded.body).toHaveLength(2)
    const next = await request('post', path + '/proposals', reloaded.headers.etag).send({ title: 'After merge' }).expect(201)
    const suffix = '/proposals/' + next.body.id
    await request('put', path + suffix, next.headers.etag).send({ candidate: { nodes: [a, b], edges: [] } }).expect(400)
    const analysis = await request('post', path + suffix + '/analyze', next.headers.etag).send({}).expect(200)
    expect(analysis.body.report.findings).toContainEqual(expect.objectContaining({ severity: 'WARN', code: 'MISSING_REFERENCE', nodeIds: [a.id] }))
  })
})
