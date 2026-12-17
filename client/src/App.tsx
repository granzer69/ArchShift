import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react'
import {ArrowDownToLine, ArrowLeft, ArrowRight, Box, ChevronRight, CircleAlert, GitBranch, History, KeyRound, Layers3, LockKeyhole, LogOut, Network, Pencil, Plus, RefreshCw, Save, ShieldCheck, Trash2, Workflow, X} from 'lucide-react'
import {graph as graphSchema, label, type Graph, type ProposalView, type Summary} from '../../packages/shared/index'
import {ApiError, loadView, projectPath, projectsPath, request, type Destination, type WorkspaceView} from './api'
import {Studio} from './Studio'
import {RegistryPanel} from './RegistryPanel'
import {ReportPanel} from './ReportPanel'
import {sample} from './sample'

const statuses: Record<ProposalView['status'], string> = {DRAFT: 'Draft', ANALYSED: 'Analyzed', IN_REVIEW: 'In review', CHANGES_REQUESTED: 'Changes requested', APPROVED: 'Approved', MERGED: 'Merged'}
const tabs = [
  {tab: 'baseline', label: 'Baseline', Icon: Network}, {tab: 'proposals', label: 'Proposals', Icon: GitBranch},
  {tab: 'registry', label: 'Registry', Icon: ShieldCheck}, {tab: 'history', label: 'Version history', Icon: History},
] as const

function Brand() {
  return <div className="brand"><span className="brand-mark"><Workflow size={19} aria-hidden="true"/></span><strong>ArchShift</strong></div>
}

function Dialog({title, children, close}: {title: string; children: ReactNode; close: () => void}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={event => {event.preventDefault(); close()}}>
    <header><h2 id="dialog-title">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={close}><X size={19}/></button></header>
    {children}
  </dialog>
}

type DialogContent = {title: string; render: ReactNode; cancel?: () => void}
type Draft = {etag: string; original: Graph; graph: Graph}
type Side = 'BASE' | 'CANDIDATE'

function sameGraph(a: Graph, b: Graph) {
  const first = graphSchema.safeParse(a)
  const second = graphSchema.safeParse(b)
  return first.success && second.success && JSON.stringify(first.data) === JSON.stringify(second.data)
}
const formatDate = (date: string) => new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(date))
const problemText = (error: unknown) => error instanceof ApiError ? error.message : 'ArchShift could not complete that operation.'

function validatedLabel(form: HTMLFormElement, field: string, max = 80) {
  const input = form.elements.namedItem(field)
  if (!(input instanceof HTMLInputElement)) return
  const result = label(max).safeParse(input.value)
  if (result.success) return result.data
  input.setCustomValidity('Enter between 1 and ' + max + ' characters using ordinary text.')
  input.reportValidity()
}

function RowStatus({proposal}: {proposal: Pick<ProposalView, 'stale' | 'status'>}) {
  return <span className={'status-chip ' + (proposal.stale ? 'stale' : proposal.status.toLowerCase())}>{proposal.stale ? 'Stale · ' : ''}{statuses[proposal.status]}</span>
}
function Banner({title, children, tone = 'info'}: {title: string; children?: ReactNode; tone?: 'info' | 'warning' | 'error'}) {
  return <div className={'banner ' + tone} role={tone === 'error' ? 'alert' : undefined}>
    {tone === 'info' ? <LockKeyhole size={17}/> : <CircleAlert size={17}/>}<div><strong>{title}</strong>{children}</div>
  </div>
}

export function App() {
  const [token, setToken] = useState('')
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [initial, setInitial] = useState<Summary[]>([])

  async function signIn(event: FormEvent) {
    event.preventDefault()
    const value = input.trim()
    setError('')
    if (!/^[0-9a-f]{64}$/.test(value)) {
      setError('Enter the 64-character lowercase hex token configured on the local server.')
      return
    }
    setBusy(true)
    try {
      const {data} = await request<Summary[]>(value, projectsPath)
      setInput('')
      setInitial(data)
      setToken(value)
    } catch (error) {
      setInput('')
      setError(problemText(error))
    } finally {
      setBusy(false)
    }
  }

  if (token) return <Workspace token={token} initial={initial} endSession={reason => {
    setToken('')
    setInitial([])
    setError(reason ?? '')
  }}/>

  return <div className="signin-page">
    <header className="signin-header"><Brand/><div className="local-label"><span/>Local workspace</div></header>
    <main className="signin-layout">
      <section className="signin-story">
        <span className="eyebrow"><GitBranch size={16}/> Architecture change studio</span>
        <h1>Know the impact<br/>before you ship.</h1>
        <p>Model your system, branch a change, and trace its impact before it reaches the baseline.</p>
        <div className="sign-in-diagram" aria-hidden="true">
          <div><Box size={20}/><strong>Baseline</strong></div><ChevronRight size={20}/><div><GitBranch size={20}/><strong>Proposal</strong></div><ChevronRight size={20}/><div><ShieldCheck size={20}/><strong>Review</strong></div>
        </div>
      </section>
      <form onSubmit={signIn} className="signin-card" autoComplete="off">
        <span className="card-mark"><KeyRound size={22}/></span><h2>Sign in to ArchShift</h2>
        <p>Enter the owner token from your local ArchShift server.</p>
        <label>Owner token<input value={input} onChange={event => setInput(event.target.value)} autoComplete="off" spellCheck={false} type="password" required disabled={busy}/></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={17}/></button>
        <small><LockKeyhole size={13}/> Your token is kept in memory for this session.</small>
      </form>
    </main>
  </div>
}

function Workspace({token, initial, endSession}: {token: string; initial: Summary[]; endSession: (reason?: string) => void}) {
  const [projects, setProjects] = useState(initial)
  const [projectId, setProjectId] = useState('')
  const [destination, setDestination] = useState<Destination>({tab: 'baseline'})
  const [view, setView] = useState<WorkspaceView>()
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [projectListError, setProjectListError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)
  const readGeneration = useRef(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<DialogContent>()
  const [draft, setDraft] = useState<Draft>()
  const [registryEtag, setRegistryEtag] = useState<string>()
  const [registryEditor, remountRegistry] = useState(0)
  const [baselineCanvas, remountBaseline] = useState(0)
  const [side, setSide] = useState<Side>('CANDIDATE')
  const [highlight, setHighlight] = useState<string[]>()
  const dirty = !!(draft || registryEtag)
  const closeDialog = () => setDialog(undefined)
  const unavailable = busy || loading || !!loadError

  useEffect(() => {
    const controller = new AbortController()
    request<Summary[]>(token, projectsPath, {signal: controller.signal}).then(({data}) => {
      if (!controller.signal.aborted) {
        setProjects(data)
        setProjectListError('')
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) endSession(problemText(error))
      else setProjectListError(problemText(error))
    })
    return () => controller.abort()
  }, [token, refresh])

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()
    const generation = readGeneration.current
    loadView(token, projectId, destination, controller.signal).then(current => {
      if (!controller.signal.aborted && readGeneration.current === generation) {
        setView(current)
        setLoading(false)
        setLoadError('')
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted || readGeneration.current !== generation) return
      if (error instanceof ApiError && error.status === 401) {
        endSession(problemText(error))
        return
      }
      setLoadError(problemText(error))
      setLoading(false)
    })
    return () => controller.abort()
  }, [token, projectId, destination, refresh])

  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {event.preventDefault(); event.returnValue = ''}
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  function reload() {
    readGeneration.current += 1
    setLoadError('')
    setLoading(!!projectId)
    setRefresh(count => count + 1)
  }

  function leave(action: () => void) {
    if (!dirty) {action(); return}
    setDialog({title: 'Discard unsaved edits?', render: <>
      <p>Your unsaved edits will be lost if you leave this view.</p>
      <div className="dialog-actions"><button onClick={closeDialog}>Keep editing</button><button className="danger" onClick={() => {
        setDraft(undefined)
        setRegistryEtag(undefined)
        remountRegistry(count => count + 1)
        closeDialog()
        action()
      }}>Discard and leave</button></div>
    </>})
  }

  function navigate(nextProject: string, next: Destination) {
    if (busy) return
    leave(() => {
      readGeneration.current += 1
      setError('')
      setNotice('')
      setLoadError('')
      setView(undefined)
      setLoading(!!nextProject)
      setProjectId(nextProject)
      setDestination(next)
      setSide('CANDIDATE')
      setHighlight(undefined)
    })
  }

  function handleFailure(error: unknown) {
    if (error instanceof ApiError) {
      if (error.status === 401) {endSession(problemText(error)); return}
      if (['REVISION_CONFLICT', 'STALE_PROPOSAL', 'ANALYSIS_OUTDATED'].includes(error.code)) {
        setError(problemText(error) + ' Review the latest project before making another change.')
        reload()
        return
      }
      if (error.status >= 500 || error.status === 0) {
        setError(problemText(error) + ' The write may have reached the server. Check the refreshed project before retrying.')
        reload()
        return
      }
    }
    setError(problemText(error))
  }

  async function write<T>(path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body: unknown, etag: string | undefined, accept: (data: T) => void) {
    if (writing.current) return false
    writing.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const {data} = await request<T>(token, path, {method, body, etag})
      readGeneration.current += 1
      accept(data)
      setRefresh(count => count + 1)
      return true
    } catch (error) {
      handleFailure(error)
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  function openProjectForm(rename = false) {
    const current = view
    setDialog({title: rename ? 'Rename project' : 'Create a project', render:
      <form onSubmit={event => {
        event.preventDefault()
        const name = validatedLabel(event.currentTarget, 'name')
        if (!name) return
        closeDialog()
        void write<Summary>(rename ? projectPath(projectId) : projectsPath, rename ? 'PATCH' : 'POST', {name}, rename ? current?.etag : undefined, data => {
          setProjects(previous => [data, ...previous.filter(project => project.id !== data.id)])
          setNotice(rename ? 'Project renamed.' : 'Project created.')
          setLoading(true)
          if (!rename) {
            setView(undefined)
            setProjectId(data.id)
            setDestination({tab: 'baseline'})
          }
        })
      }}>
        <label>Project name<input name="name" required onInput={event => event.currentTarget.setCustomValidity('')} autoFocus defaultValue={rename ? current?.project.name : ''} placeholder="e.g. Commerce Platform"/></label>
        <div className="dialog-actions"><button type="button" onClick={closeDialog}>Cancel</button><button className="primary">{rename ? 'Save name' : 'Create project'}</button></div>
      </form>})
  }

  function deleteProject() {
    if (!view) return
    setDialog({title: 'Delete project?', render: <>
      <p>Permanently delete <strong>{view.project.name}</strong> and its proposals, registry, and version history?</p>
      <div className="dialog-actions"><button onClick={closeDialog}>Cancel</button><button className="danger" onClick={() => {
        closeDialog()
        void write<void>(projectPath(projectId), 'DELETE', undefined, view.etag, () => {
          setProjects(previous => previous.filter(project => project.id !== projectId))
          setView(undefined)
          setProjectId('')
          setLoading(false)
          setNotice('Project deleted.')
        })
      }}>Delete project</button></div>
    </>})
  }

  function branch() {
    const current = view
    if (!current) return
    const first = !current.project.currentVersion
    function create(title: string) {
      closeDialog()
      void write<ProposalView>(projectPath(projectId) + '/proposals', 'POST', {title}, current!.etag, data => {
        setNotice(first ? 'Baseline frozen as version 1. Proposal created.' : 'Proposal created.')
        setView(undefined)
        setLoading(true)
        setDestination({tab: 'proposals', proposalId: data.id})
        setSide('CANDIDATE')
        setHighlight(undefined)
      })
    }
    setDialog({title: 'New proposal', render: <form onSubmit={event => {
      event.preventDefault()
      const title = validatedLabel(event.currentTarget, 'title')
      if (!title) return
      if (!first) {create(title); return}
      const names = new Map(current.baseline.nodes.map(node => [node.id, node.label]))
      setDialog({title: 'Freeze the baseline and branch?', render: <>
        <p>The architecture below will become immutable <strong>version 1</strong>. After this, component and dependency edits must go through proposals. You can still move baseline components.</p>
        <div className="freeze-list">
          <strong>{current.baseline.nodes.length} components · {current.baseline.edges.length} dependencies</strong>
          <ul>{current.baseline.nodes.map(node => <li key={node.id}>{node.label} · {node.kind}
            {Object.entries(node.metadata).map(([tag, value]) => <small key={tag}> · {tag} {value}</small>)}</li>)}
          {current.baseline.edges.map(edge => <li key={edge.id}>{names.get(edge.source)} → {names.get(edge.target)} · {edge.type}
            {edge.optional && ' · Optional'}{edge.sensitive && ' · Sensitive'}</li>)}</ul>
        </div>
        <div className="dialog-actions"><button onClick={closeDialog}>Cancel</button><button className="primary" onClick={() => create(title)}>Confirm freeze and branch</button></div>
      </>})
    }}>
      <label>Proposal title<input name="title" required onInput={event => event.currentTarget.setCustomValidity('')} autoFocus placeholder="e.g. Add order notifications"/></label>
      <p>Starts from {first ? 'the saved working baseline' : 'version ' + current.project.currentVersion} and registry revision {current.project.rulesRevision}.</p>
      <div className="dialog-actions"><button type="button" onClick={closeDialog}>Cancel</button><button className="primary">Create proposal</button></div>
    </form>})
  }

  function changeGraph(next: Graph, saved: Graph) {
    if (!view || unavailable) return
    if (sameGraph(next, saved) && (!draft || view.etag === draft.etag)) {
      setDraft(undefined)
    } else {
      setDraft(draft ? {...draft, graph: next} : {graph: next, original: saved, etag: view.etag})
    }
  }

  function saveGraph() {
    if (!view || !draft || unavailable || draft.etag !== view.etag) return
    const parsed = graphSchema.safeParse(draft.graph)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      setError((issue.path.length ? issue.path.join(' / ') + ' · ' : '') + issue.message)
      return
    }
    const id = view.proposal?.id
    const path = projectPath(projectId) + (id ? '/proposals/' + id : '/architecture')
    void write(path, 'PUT', id ? {candidate: parsed.data} : parsed.data, draft.etag, () => {
      setDraft(undefined)
      setLoading(true)
      setNotice(id ? 'Candidate saved.' : 'Architecture saved.')
    })
  }

  function transition(command: 'analyze' | 'review' | 'request-changes' | 'approve' | 'merge', body: object = {}) {
    if (!view?.proposal || unavailable || draft) return
    const path = projectPath(projectId) + '/proposals/' + view.proposal.id + '/' + command
    const outcomes = {
      analyze: 'Analysis complete.', review: 'Proposal submitted for review.', 'request-changes': 'Changes requested.',
      approve: 'Proposal approved.', merge: 'Proposal merged. The new baseline is available in version history.',
    }
    void write(path, 'POST', body, view.etag, () => {
      setLoading(true)
      setNotice(outcomes[command])
      setHighlight(undefined)
      setSide('CANDIDATE')
    })
  }

  function askForChanges() {
    setDialog({title: 'Request changes', render: <form onSubmit={event => {
      event.preventDefault()
      const feedback = validatedLabel(event.currentTarget, 'feedback', 500)
      if (!feedback) return
      closeDialog()
      transition('request-changes', {feedback})
    }}>
      <label>Feedback<input name="feedback" required onInput={event => event.currentTarget.setCustomValidity('')} autoFocus/></label>
      <div className="dialog-actions"><button type="button" onClick={closeDialog}>Cancel</button><button className="primary">Send feedback</button></div>
    </form>})
  }

  async function saveRegistry(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) {
    if (!view || unavailable) return false
    if (registryEtag && view.etag !== registryEtag) {
      setError('The registry editor is based on an earlier project revision. Reconcile it before previewing this edit.')
      return false
    }
    const [, group, entryId] = path.split('/')
    if (group !== 'contracts' && group !== 'journeys' && group !== 'tests') return false
    const before = view.registry[group].find(entry => entry.id === entryId)
    const affected = view.proposals.filter(proposal => !proposal.stale && proposal.status !== 'MERGED')
    const labels = {contracts: 'contract', journeys: 'journey', tests: 'regression test'}
    const names = new Map<string, string>(view.baseline.nodes.map(item => [item.id, item.label]))
    for (const item of view.registry.journeys) names.set(item.id, item.name)
    const displayValue = (_key: string, value: unknown) => typeof value === 'string' && names.has(value) ? names.get(value) + ' (' + value + ')' : value
    const confirmed = await new Promise<boolean>(resolve => {
      const cancel = () => {resolve(false); closeDialog()}
      setDialog({title: 'Preview registry edit', cancel, render: <>
        <p>{method === 'DELETE' ? 'Delete' : method === 'PUT' ? 'Replace' : 'Create'} {labels[group]}.</p>
        {before && <><h3>Saved entry</h3><pre>{JSON.stringify(before, displayValue, 2)}</pre></>}
        {body !== undefined && <><h3>Proposed entry</h3><pre>{JSON.stringify(body, displayValue, 2)}</pre></>}
        {affected.length ? <><p><strong>These open proposals will become stale.</strong></p><ul>{affected.map(proposal => <li key={proposal.id}>{proposal.title}</li>)}</ul></> : <p>No open proposals will become stale.</p>}
        <div className="dialog-actions"><button onClick={cancel}>Cancel</button><button className={method === 'DELETE' ? 'danger' : 'primary'} onClick={() => {
          resolve(true)
          closeDialog()
        }}>Confirm registry edit</button></div>
      </>})
    })
    if (!confirmed) return false
    return write(projectPath(projectId) + path, method, body, view.etag, () => {
      setLoading(true)
      setRegistryEtag(undefined)
      setNotice('Registry updated.')
    })
  }

  function exportDraft() {
    if (!draft) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft.graph, null, 2)], {type: 'application/json'}))
    const link = document.createElement('a')
    link.href = url
    link.download = 'archshift-unsaved-graph.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const proposal = view?.proposal
  const staleDraft = !!(draft && view && draft.etag !== view.etag)
  const staleRegistry = !!(registryEtag && view && registryEtag !== view.etag)
  const savedGraph = destination.tab === 'baseline' ? view?.baseline : proposal?.candidate
  const canReapply = savedGraph && draft && (sameGraph(savedGraph, draft.original) || sameGraph(savedGraph, draft.graph))
  const currentTitle = tabs.find(item => item.tab === destination.tab)?.label
  return <>
    <a className="skip-link" href="#main-content">Skip to workspace</a>
    <header className="topbar">
      <Brand/>
      <div className="topbar-right"><span className="local-label"><span/>Local workspace</span><button onClick={() => leave(() => endSession())} disabled={busy}><LogOut size={16}/> Sign out</button></div>
    </header>
    <div className="workspace">
      <aside className="sidebar" aria-label="Projects">
        <div className="sidebar-title"><h2>Projects</h2><button className="icon-button" onClick={() => leave(() => openProjectForm())} disabled={busy} aria-label="Create project"><Plus size={19}/></button></div>
        <nav aria-label="Project list">
          {projects.map(project => <button key={project.id} disabled={busy} className={'project-link ' + (project.id === projectId ? 'active' : '')} aria-current={project.id === projectId ? 'true' : undefined}
            onClick={() => {if (project.id !== projectId) navigate(project.id, {tab: 'baseline'})}}>
            <span className="project-mark"><Layers3 size={16}/></span><span>{project.name}</span><ChevronRight size={15}/>
          </button>)}
        </nav>
        {!projects.length && <p className="sidebar-empty">Your projects will appear here.</p>}
        {projectListError && <p className="sidebar-empty" role="alert">{projectListError} <button onClick={reload}>Retry</button></p>}
      </aside>
      <main id="main-content" className="workspace-main" tabIndex={-1}>
        {error && <Banner title={error} tone="error"/>}
        {notice && <div className="notice" role="status">{notice}<button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={17}/></button></div>}
        {!projectId && <section className="welcome">
          <div className="welcome-mark"><Network size={28}/></div>
          <h1>Architecture workspace</h1>
          <p>{projects.length ? 'Choose a project to open its architecture, proposals, and version history.' : 'Create a project to model an architecture and review proposed changes.'}</p>
          <button className="primary" disabled={busy} onClick={() => leave(() => openProjectForm())}><Plus size={18}/> New project</button>
        </section>}
        {projectId && <>
          <div className="project-heading">
            <div>
              <div className="breadcrumb">Projects <ChevronRight size={14}/> {currentTitle}</div>
              <h1>{view?.project.name ?? projects.find(project => project.id === projectId)?.name ?? 'Project'}</h1>
              {view && <p>{view.project.currentVersion ? 'Baseline v' + view.project.currentVersion : 'Working baseline'} <span aria-hidden="true">·</span> Registry revision {view.project.rulesRevision}</p>}
            </div>
            <div className="heading-actions">
              <button onClick={reload} disabled={busy || loading}><RefreshCw size={16}/> Reload</button>
              <button className="icon-button" onClick={() => openProjectForm(true)} disabled={!view || unavailable || dirty} aria-label="Rename project"><Pencil size={17}/></button>
              <button className="icon-button delete-project" onClick={deleteProject} disabled={!view || unavailable || dirty} aria-label="Delete project"><Trash2 size={17}/></button>
            </div>
          </div>
          <nav className="project-tabs" aria-label="Project views">{tabs.map(({tab, label, Icon}) =>
            <button key={tab} aria-current={destination.tab === tab ? 'page' : undefined} disabled={busy}
              onClick={() => {if (tab !== destination.tab || (tab === 'proposals' && destination.tab === 'proposals' && !!destination.proposalId)) navigate(projectId, {tab})}}><Icon size={17}/>{label}</button>
          )}</nav>
          {loading && <p className="loading" role="status"><RefreshCw size={16}/> Loading project…</p>}
          {loadError && <Banner tone="error" title={loadError}><button onClick={reload}>Retry</button></Banner>}
          {staleDraft && <Banner tone="warning" title="Your graph edits use an earlier project revision.">
            <p>{canReapply ? 'The saved graph matches your original graph or your draft. Review it before continuing.' :
              'The saved graph has changed. Download the draft to keep a copy, then manually reapply your intended edits.'}</p>
            <div className="inline-actions">
              {canReapply && <button disabled={unavailable || proposal?.stale || proposal?.status === 'MERGED'} onClick={() => {
                if (draft && sameGraph(savedGraph, draft.graph)) setDraft(undefined)
                else if (draft && view) setDraft({...draft, etag: view.etag, original: savedGraph})
                setError('')
              }}>Reconcile graph edits</button>}
              <button onClick={exportDraft}><ArrowDownToLine size={16}/> Download draft</button>
              <button disabled={unavailable} onClick={() => {setDraft(undefined); setError('')}}>Discard draft</button>
            </div>
          </Banner>}
          {loadError && draft && !staleDraft && <button onClick={exportDraft}><ArrowDownToLine size={16}/> Download draft</button>}
          {view && destination.tab === 'baseline' && <>
            <div className="section-heading"><div><h2>Architecture baseline</h2><p>{view.project.currentVersion ? 'Move components to arrange your live map. Branch a proposal to edit the architecture.' : 'Model your components and their dependencies, then branch the first proposal.'}</p></div>
              <div className="inline-actions">
                {!view.project.currentVersion && !view.baseline.nodes.length && !draft && <button disabled={unavailable} onClick={() => {
                  changeGraph(sample(), view.baseline)
                  remountBaseline(count => count + 1)
                }}>Load example</button>}
                {draft && !staleDraft && <button onClick={() => setDraft(undefined)} disabled={unavailable}>Discard draft</button>}
                <button disabled={!draft || staleDraft || unavailable} onClick={saveGraph}><Save size={16}/> Save architecture</button>
                <button className="primary" disabled={dirty || unavailable} onClick={branch}><GitBranch size={17}/> New proposal</button>
              </div>
            </div>
            {draft && !staleDraft && <p className="draft-indicator" role="status">Unsaved architecture edits</p>}
            <Studio key={projectId + 'baseline' + baselineCanvas} graph={staleDraft ? view.baseline : draft?.graph ?? view.baseline} locked={!!view.project.currentVersion}
              readOnly={unavailable || staleDraft} onChange={next => changeGraph(next, view.baseline)}/>
          </>}
          {view && destination.tab === 'proposals' && !proposal && <>
            <div className="section-heading"><div><h2>Proposals</h2><p>Review architectural changes against the baseline they branched from.</p></div><button className="primary" disabled={unavailable} onClick={branch}><GitBranch size={17}/> New proposal</button></div>
            {view.proposals.length ? <ul className="record-list">{view.proposals.map(item => <li key={item.id}>
              <button disabled={unavailable} onClick={() => navigate(projectId, {tab: 'proposals', proposalId: item.id})}>{item.title}</button>
              <span>Based on v{item.baseVersion} · {formatDate(item.updatedAt)}</span><RowStatus proposal={item}/>
            </li>)}</ul> : <div className="empty-panel"><GitBranch size={27}/><h3>No proposals yet</h3><p>Branch the saved baseline to start a change.</p></div>}
          </>}
          {view && proposal && view.base && destination.tab === 'proposals' && <>
            <button className="text-button back-button" disabled={busy} onClick={() => navigate(projectId, {tab: 'proposals'})}><ArrowLeft size={16}/> All proposals</button>
            <div className="section-heading"><div><div className="title-with-status"><h2>{proposal.title}</h2><RowStatus proposal={proposal}/></div>
              <p>Base v{proposal.baseVersion} <span aria-hidden="true">·</span> Candidate revision {proposal.revision} <span aria-hidden="true">·</span> Registry revision {proposal.rulesRevision}</p></div>
              <div className="inline-actions">
                {!proposal.stale && proposal.status !== 'MERGED' && <>
                  <button disabled={!draft || staleDraft || unavailable} onClick={saveGraph}><Save size={16}/> Save candidate</button>
                  {(['DRAFT', 'ANALYSED'].includes(proposal.status) || view.reportProblem?.code === 'ANALYSIS_OUTDATED') &&
                    <button className="primary" onClick={() => transition('analyze')} disabled={unavailable || !!draft}>Analyze</button>}
                  {proposal.status === 'ANALYSED' && <button className="primary" onClick={() => transition('review')} disabled={unavailable || !!draft || !view.report?.changes.length}>Submit for review</button>}
                  {proposal.status === 'IN_REVIEW' && <>
                    <button onClick={askForChanges} disabled={unavailable || !!draft}>Request changes</button>
                    <button className="primary" onClick={() => transition('approve')} disabled={unavailable || !!draft || !view.report?.changes.length || view.report.findings.some(finding => finding.severity === 'BLOCK')}>Approve</button>
                  </>}
                  {proposal.status === 'APPROVED' && <button className="primary" disabled={unavailable || !!draft || !view.report?.changes.length || view.report.findings.some(finding => finding.severity === 'BLOCK')} onClick={() => setDialog({
                    title: 'Merge proposal?', render: <><p>Merge <strong>{proposal.title}</strong> to create baseline version {view.project.currentVersion + 1}.</p><div className="dialog-actions"><button onClick={closeDialog}>Cancel</button><button className="primary" onClick={() => {closeDialog(); transition('merge')}}>Confirm merge</button></div></>,
                  })}>Merge</button>}
                </>}
              </div>
            </div>
            {proposal.stale && <Banner tone="warning" title="This proposal is stale."><p>The baseline or registry has changed. Start a proposal from the current baseline and reapply the intended edits.</p><button disabled={dirty || unavailable} onClick={branch}>New proposal</button></Banner>}
            {proposal.status === 'MERGED' && <Banner title="This proposal is merged."><p>Open version history to inspect its frozen baseline.</p><button onClick={() => navigate(projectId, {tab: 'history', version: view.versions.find(version => version.proposalId === proposal.id)?.version})}>View merged version</button></Banner>}
            {proposal.feedback && <Banner title="Review feedback"><p className="feedback-text">{proposal.feedback}</p></Banner>}
            {proposal.status === 'CHANGES_REQUESTED' && <p className="inline-note">Make a semantic edit and save the candidate to return this proposal to Draft.</p>}
            {draft && !staleDraft && <div className="inline-note">Unsaved candidate edits <button onClick={() => setDraft(undefined)} disabled={unavailable}>Discard draft</button></div>}
            {view.reportProblem && <Banner tone="warning" title={view.reportProblem.message}><p>{view.reportProblem.code === 'ANALYSIS_OUTDATED' ? 'Analyze again with the current engine.' : 'Reload the project to retry loading the analysis.'}</p></Banner>}
            {!!view.report?.findings.some(finding => finding.severity === 'BLOCK') && <Banner tone="warning" title="Contract findings block approval and merge."/>}
            {view.report && !view.report.changes.length && <p className="inline-note">The analysis found no semantic changes. Review requires an architectural change.</p>}
            <div className="canvas-heading">
              <div className="segmented" aria-label="Proposal graph">
                <button aria-pressed={side === 'BASE'} onClick={() => {setSide('BASE'); setHighlight(undefined)}}>Base snapshot</button>
                <button aria-pressed={side === 'CANDIDATE'} onClick={() => {setSide('CANDIDATE'); setHighlight(undefined)}}>Candidate</button>
              </div>
              {highlight && <button onClick={() => {setSide('CANDIDATE'); setHighlight(undefined)}}>Exit evidence view</button>}
            </div>
            <Studio key={proposal.id + side + (highlight ? 'inspect' : '')} graph={side === 'BASE' ? view.base : (staleDraft || highlight ? proposal.candidate : draft?.graph ?? proposal.candidate)}
              readOnly={unavailable || side === 'BASE' || !!highlight || staleDraft || proposal.stale || proposal.status === 'MERGED'}
              highlight={highlight} onChange={next => changeGraph(next, proposal.candidate)}/>
            {view.report && <ReportPanel report={view.report} base={view.base} candidate={proposal.candidate} registry={view.registry} onHighlight={(ids, nextSide) => {
              setSide(nextSide)
              setHighlight(ids)
              document.querySelector('.canvas-heading')?.scrollIntoView({block: 'start'})
            }}/>}
          </>}
          {view && destination.tab === 'registry' && <>
            <div className="section-heading"><div><h2>Architecture registry</h2><p>Define policies and connect user journeys and tests to the architecture.</p></div></div>
            {staleRegistry && <Banner tone="warning" title="The project changed after this editor opened."><p>Review the current revision before continuing. The preview will show the saved and proposed entries.</p>
              <button disabled={unavailable} onClick={() => {setRegistryEtag(view.etag); setError('')}}>Review against current revision</button>
            </Banner>}
            <fieldset className="registry-host" disabled={unavailable}>
              <RegistryPanel key={projectId + registryEditor} registry={view.registry} baseline={view.baseline} save={saveRegistry} onEditingChange={editing => setRegistryEtag(editing ? view.etag : undefined)}/>
            </fieldset>
          </>}
          {view && destination.tab === 'history' && <>
            <div className="section-heading"><div><h2>Version history</h2><p>Inspect immutable architecture snapshots.</p></div></div>
            {view.versions.length ? <ul className="record-list">{view.versions.map(version => <li key={version.version}>
              <button aria-current={version.version === destination.version ? 'true' : undefined} disabled={unavailable}
                onClick={() => navigate(projectId, {tab: 'history', version: version.version})}>Version {version.version}</button>
              <span>{version.proposalId ? view.proposals.find(proposal => proposal.id === version.proposalId)?.title ?? 'Merged proposal' : 'Initial baseline'} · {formatDate(version.createdAt)}</span>
            </li>)}</ul> : <div className="empty-panel"><History size={27}/><h3>No frozen versions</h3><p>The first proposal freezes the working baseline as version 1.</p></div>}
            {view.version && <div className="history-snapshot">
              <h3>Version {view.version.version} snapshot</h3>
              <Studio key={'version' + view.version.version} graph={view.version.snapshot} readOnly onChange={() => {}}/>
            </div>}
          </>}
        </>}
      </main>
    </div>
    {dialog && <Dialog key={dialog.title} title={dialog.title} close={dialog.cancel ?? closeDialog}>{dialog.render}</Dialog>}
  </>
}
