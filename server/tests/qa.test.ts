import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import supertest from 'supertest'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { fields, type Component, type Graph } from '../../packages/shared/index.ts'
import { createApp } from '../src/app.ts'
import type { StoredProject } from '../src/projects-store.ts'

const token = 'd'.repeat(64)
const headers = { Host: '127.0.0.1:3000', Authorization: `Bearer ${token}` }
const client = supertest(createApp(token))
const projects = '/api/projects'
let mongo: MongoMemoryServer

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24', downloadDir: process.cwd() + '/.cache/mongo' } })
  await mongoose.connect(mongo.getUri())
  await mongoose.model('Project').init()
}, 240_000)

afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await mongoose.disconnect()
  await mongo?.stop()
})

function makeComponent(label: string): Component {
  return { id: randomUUID(), kind: 'SERVICE', label, position: { x: 0, y: 0 }, metadata: {} }
}

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

async function createProject() {
  const response = await client.post(projects).set(headers).send({ name: 'QA project' }).expect(201)
  const id = response.body.id as string
  return {
    id,
    path: `${projects}/${id}`,
    tag: response.headers.etag as string,
    snapshot: () => mongoose.connection.db!.collection<StoredProject>('projects').findOne({ _id: id }),
  }
}

async function approvedProposal() {
  const project = await createProject()
  let tag = project.tag
  const baseline = makeComponent('Baseline service')
  const candidate = { ...baseline, label: 'Candidate service' }
  const put = (path: string, body: object, revision = tag) => client.put(path).set(headers).set('If-Match', revision).send(body)
  const post = (path: string, body: object = {}, revision = tag) => client.post(path).set(headers).set('If-Match', revision).send(body)
  const read = (path: string) => client.get(path).set(headers)

  tag = (await put(`${project.path}/architecture`, { nodes: [baseline], edges: [] }).expect(200)).headers.etag
  const branch = await post(`${project.path}/proposals`, { title: 'Replace service label' }).expect(201)
  const proposalPath = `${project.path}/proposals/${branch.body.id}`
  tag = branch.headers.etag
  tag = (await put(proposalPath, { candidate: { nodes: [candidate], edges: [] } }).expect(200)).headers.etag
  for (const action of ['analyze', 'review', 'approve']) {
    tag = (await post(`${proposalPath}/${action}`).expect(200)).headers.etag
  }
  return { project, tag, baseline, candidate, proposalPath, put, post, read }
}

it.each([{ commits: false }, { commits: true }])('recovers after a storage error with commits=$commits', async ({ commits }) => {
  const { project, tag, candidate, proposalPath, post, read } = await approvedProposal()
  const original = await project.snapshot()
  const replaceOne = mongoose.mongo.Collection.prototype.replaceOne
  vi.spyOn(mongoose.mongo.Collection.prototype, 'replaceOne').mockImplementationOnce(async function (this: mongoose.mongo.Collection, ...args) {
    if (commits) {
      const result = await replaceOne.apply(this, args)
      expect(result).toMatchObject({ acknowledged: true, matchedCount: 1 })
    }
    throw new mongoose.mongo.MongoNetworkError('Simulated lost connection at write boundary')
  })

  const failed = await post(`${proposalPath}/merge`).expect(503)
  expect(failed.body).toEqual({ error: { code: 'STORAGE_UNAVAILABLE', message: 'storage unavailable' } })
  expect(failed.headers.etag).toBeUndefined()

  const proposal = await read(proposalPath).expect(200)
  const versions = await read(`${project.path}/versions`).expect('ETag', proposal.headers.etag).expect(200)
  if (commits) {
    expect(proposal.body.status).toBe('MERGED')
    expect(versions.body.map(({ version }: { version: number }) => version)).toEqual([2, 1])
    await post(`${proposalPath}/merge`, {}, tag).expect(412)
    await post(`${proposalPath}/merge`, {}, proposal.headers.etag).expect(409)
  } else {
    expect(proposal.headers.etag).toBe(tag)
    expect(proposal.body.status).toBe('APPROVED')
    expect(versions.body.map(({ version }: { version: number }) => version)).toEqual([1])
    expect(await project.snapshot()).toEqual(original)
    await post(`${proposalPath}/merge`, {}, proposal.headers.etag).expect(200)
  }

  const stored = await project.snapshot()
  expect(stored?.revision).toBe(original!.revision + 1)
  expect(stored?.versions.map(({ version }) => version)).toEqual([1, 2])
  expect(stored?.versions[0]).toEqual(original?.versions[0])
  expect(stored?.versions[1].snapshot.nodes).toEqual([candidate])
})

it('rejects a merge whose read raced a live layout save and preserves the winning layout on retry', async () => {
  const { project, baseline, candidate, proposalPath, put, post, read } = await approvedProposal()
  const original = await project.snapshot()
  const replaceOne = mongoose.mongo.Collection.prototype.replaceOne
  const mergeAtWrite = deferred()
  const releaseMerge = deferred()
  vi.spyOn(mongoose.mongo.Collection.prototype, 'replaceOne').mockImplementationOnce(async function (this: mongoose.mongo.Collection, ...args) {
    mergeAtWrite.resolve()
    await releaseMerge.promise
    return replaceOne.apply(this, args)
  })

  const racingMerge = post(`${proposalPath}/merge`).then(response => response)
  const moved = { ...baseline, position: { x: 731, y: -58 } }
  const layout = await (async () => {
    try {
      await Promise.race([mergeAtWrite.promise, racingMerge.then(({ status }) => { throw Error(`Merge finished before write fence: ${status}`) })])
      return await put(`${project.path}/architecture`, { nodes: [moved], edges: [] }).expect(200)
    } finally {
      releaseMerge.resolve()
    }
  })()
  expect((await racingMerge).status).toBe(412)
  const afterRace = await read(proposalPath).expect('ETag', layout.headers.etag).expect(200)
  expect(afterRace.body).toMatchObject({ status: 'APPROVED', stale: false })
  expect((await project.snapshot())?.versions).toEqual(original?.versions)

  await post(`${proposalPath}/merge`, {}, layout.headers.etag).expect(200)
  const stored = await project.snapshot()
  expect(stored?.revision).toBe(original!.revision + 2)
  expect(stored?.versions[0]).toEqual(original?.versions[0])
  expect(stored?.versions[1].snapshot.nodes).toEqual([{ ...candidate, position: moved.position }])
  expect(stored?.baseline).toEqual(stored?.versions[1].snapshot)
})

function graphAtSize(bytes: number): Graph {
  const nodes = Array.from({ length: 64 }, () => makeComponent('🧱'.repeat(80)))
  for (const node of nodes) node.metadata = Object.fromEntries(fields.map(field => [field, 'x']))
  const graph = { nodes, edges: [] }
  let remaining = bytes - mongoose.mongo.BSON.calculateObjectSize(graph)
  for (const node of nodes) {
    for (const field of fields) {
      const allowance = Math.min(remaining, 39 * 4)
      node.metadata[field] += '🧱'.repeat(Math.floor(allowance / 4)) + 'x'.repeat(allowance % 4)
      remaining -= allowance
    }
  }
  expect(mongoose.mongo.BSON.calculateObjectSize(graph)).toBe(bytes)
  return graph
}

it('persists exactly 64 KiB BSON and rejects a valid-shaped graph one byte over without a write', async () => {
  const project = await createProject()
  const save = (tag: string, graph: Graph) => client.put(`${project.path}/architecture`).set(headers).set('If-Match', tag).send(graph)
  const accepted = await save(project.tag, graphAtSize(64 * 1024)).expect(200)
  const original = await project.snapshot()
  expect(mongoose.mongo.BSON.calculateObjectSize(original!.baseline)).toBe(64 * 1024)
  const rejected = await save(accepted.headers.etag, graphAtSize(64 * 1024 + 1)).expect(413)
  expect(rejected.body.error.code).toBe('PAYLOAD_TOO_LARGE')
  expect(await project.snapshot()).toEqual(original)
  await client.get(`${project.path}/architecture`).set(headers).expect('ETag', accepted.headers.etag).expect(200, accepted.body)
})
