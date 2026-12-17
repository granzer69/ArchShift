import type {Report, Graph, Registry, Summary, ProposalView, Version, VersionInfo} from '../../packages/shared/index'

export const projectsPath = '/api/projects'
export const projectPath = (projectId: string) => projectsPath + '/' + projectId
export type ProposalSummary = Omit<ProposalView, 'candidate'>
export type Destination =
  | {tab: 'baseline' | 'registry'}
  | {tab: 'proposals'; proposalId?: string}
  | {tab: 'history'; version?: number}

export class ApiError extends Error {
  constructor(readonly code: string, message: string, readonly status = 0) {
    super(message)
  }
}

export async function request<T>(token: string, path: string, options: {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  etag?: string
  signal?: AbortSignal
} = {}): Promise<{data: T; etag: string | null}> {
  const headers: Record<string, string> = {Authorization: 'Bearer ' + token}
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.etag) headers['If-Match'] = options.etag
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    headers, signal: options.signal, cache: 'no-store', credentials: 'omit', redirect: 'error',
  }).catch((error: unknown) => {
    if (options.signal?.aborted) throw error
    throw new ApiError('NETWORK_ERROR', 'Could not reach ArchShift. Check that the local server is running.')
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new ApiError(
      data?.error?.code ?? 'HTTP_ERROR',
      data?.error?.message ?? 'The server could not complete the request.',
      response.status,
    )
  }
  const data = response.status === 204 ? undefined : await response.json().catch(() => {
    throw new ApiError('BAD_RESPONSE', 'The server returned an unreadable response.')
  })
  return {data, etag: response.headers.get('ETag')}
}

export type WorkspaceView = {
  project: Summary
  etag: string
  baseline: Graph
  registry: Registry
  proposals: ProposalSummary[]
  versions: VersionInfo[]
  version?: Version
  proposal?: ProposalView
  base?: Graph
  report?: Report
  reportProblem?: ApiError
}

function revisionMismatch() {
  return new ApiError('REVISION_CONFLICT', 'The project changed while loading. Reload to get a consistent view.')
}

async function readView(token: string, projectId: string, destination: Destination, signal: AbortSignal): Promise<WorkspaceView> {
  const path = projectPath(projectId)
  const {data: project, etag} = await request<Summary>(token, path, {signal})
  if (project.id !== projectId || etag !== '"' + project.revision + '"') throw revisionMismatch()

  async function read<T>(suffix: string) {
    const reply = await request<T>(token, path + suffix, {signal})
    if (reply.etag !== etag) throw revisionMismatch()
    return reply.data
  }

  const versionNumber = destination.tab === 'history' ? destination.version : undefined
  const proposalId = destination.tab === 'proposals' ? destination.proposalId : undefined
  const proposalPath = '/proposals/' + proposalId
  const [baseline, contracts, journeys, tests, proposals, versions, proposal, version] = await Promise.all([
    read<Graph>('/architecture'),
    read<Registry['contracts']>('/contracts'),
    read<Registry['journeys']>('/journeys'),
    read<Registry['tests']>('/tests'),
    read<ProposalSummary[]>('/proposals'),
    read<VersionInfo[]>('/versions'),
    proposalId ? read<ProposalView>(proposalPath) : undefined,
    versionNumber ? read<Version>('/versions/' + versionNumber) : undefined,
  ])
  const general = {project, etag, baseline, registry: {contracts, journeys, tests}, proposals, versions}
  if (version && version.version !== versionNumber) throw revisionMismatch()
  if (!proposal) return {...general, version}
  if (proposal.id !== proposalId) throw revisionMismatch()

  const [base, result] = await Promise.all([
    read<Version>('/versions/' + proposal.baseVersion),
    proposal.analysis && !proposal.stale && proposal.status !== 'MERGED'
      ? read<Report>(proposalPath + '/analysis').then(report => ({report})).catch(async (error: unknown) => {
        if (error instanceof ApiError && ['STALE_PROPOSAL','INVALID_TRANSITION'].includes(error.code)) throw revisionMismatch()
        // Distinguish a concurrent semantic edit from a same-revision engine upgrade.
        if (error instanceof ApiError && error.code === 'ANALYSIS_OUTDATED') await read<Summary>('')
        if (error instanceof ApiError && error.code === 'REVISION_CONFLICT') throw error
        if (error instanceof ApiError && ![401, 403, 404, 412].includes(error.status)) return {reportProblem: error}
        throw error
      })
      : undefined,
  ])
  if (base.version !== proposal.baseVersion) throw revisionMismatch()
  if (result && 'report' in result && result.report) {
    const binding = result.report.binding
    if (!proposal.analysis
      || binding.baseVersion !== proposal.baseVersion
      || binding.rulesRevision !== proposal.rulesRevision
      || binding.proposalRevision !== proposal.revision
      || binding.engineVersion !== proposal.analysis.engineVersion) throw revisionMismatch()
  }
  return {...general, proposal, base: base.snapshot, ...result}
}

export async function loadView(token: string, projectId: string, destination: Destination, signal: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await readView(token, projectId, destination, signal)
    } catch (error) {
      if (signal.aborted || attempt >= 2 || !(error instanceof ApiError) || error.code !== 'REVISION_CONFLICT') throw error
    }
  }
}
