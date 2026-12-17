# Decision log | S0

Design recommendations dated 16 Dec 2026. Acceptance and independent review status live in [STATE](STATE.md). The [S0 packet](S0.md) records the submission cutoff, time budget and review assignments. D01–D07 cover FR-001 through FR-015. The later Phase 4 directive includes FR-016 and FR-017 after the core workflow. Other P1 features remain deferred.

| ID | Choice and rationale | Alternative and consequence |
|---|---|---|
| D01 | Modular MERN monolith, shared strict TypeScript schemas and pure deterministic engine. One process serves the UI and API. | Separate services add deployment and consistency work. Keep module boundaries testable in-process. |
| D02 | Local single owner, loopback only, server token and explicit self-review. Supports a protected demonstration with minimal credential handling. | Anonymous access leaves local requests unauthenticated. Multi-user accounts and independent approval require a separate trust design before hosting. Token possession grants full local access. |
| D03 | Embed bounded history and proposals. Fence every write by project revision to commit a merge in one MongoDB operation on a standalone server. | Multiple collections need transactional coordination. The chosen approach trades write amplification, early capacity limits and unrelated-tab conflicts for a small consistency surface. |
| D04 | Freeze v1 on first branch. All later semantic changes go through proposals. Preserve live layout on merge and keep historical layouts frozen. | Direct baseline edits would bypass review. Proposal positioning of retained nodes stays private to that branch. |
| D05 | Bind analysis and approval to the candidate, base, rules and engine. Recompute from trusted inputs. Contract and journey edits invalidate open branches. | Caching reports or automatic rebasing saves work but complicates freshness. Owners must rebranch on staleness. Historical graph inspection excludes reconstruction of past policy reports. |
| D06 | Compare both graph sides, restrict first hops by change type, then follow possible downstream effects. Return one shortest witness per component per side. | Unfiltered reachability adds noise. All paths can grow exponentially. The selected model can miss unmodeled dependencies and overstate indirect impact. |
| D07 | Check every candidate violation, including inherited violations. Keep missing registry references visible. | Checking only new violations permits existing blockers to persist. Requiring every retired component to remain referenced by a live node would obstruct removals. Owners must repair or explicitly change a blocking rule and rebranch. |

Revisit D02 before sharing a running service and D03 before lifting any capacity bound. Neither a public repository nor a successful local demo authorizes public deployment.

## Phase 4 addendum

- D08 refines D06. Prefer a required witness and otherwise report conditional exposure. Two bounded breadth-first searches preserve deterministic order when an optional shortcut competes with a longer required path. Do not infer numerical risk. Apply NO_SENSITIVE_EXTERNAL to declared relationships, without scanning payloads or inferring data classification.
- D09 extends D05 to test mappings. Test changes advance rulesRevision. Derive recommendations and implementation tasks from indexed report evidence. A separate execution service, stored reports and task lifecycle would add trust and consistency concerns without improving the required walkthrough.

The S0 review predates this addendum. Require fresh checks for optional shortcuts, optional-only tails, flag-only edits, sensitive edges in both directions, inherited findings, repeated journey matches, stale test mappings and blueprint source references.

## D10 · Principal architect review of R01–R07

Approved the design choices in the [adoption matrix](COMPETITIVE_MATRIX.md) with the boundaries below. This review uses the [pinned source inspection](COMPETITIVE_RESEARCH.md). It authorizes independent implementation of concepts only. Upstream runtime behavior and ArchShift acceptance still require separate evidence.

| Source | Decision and rationale |
|---|---|
| R01 OpsLens | ADAPT reverse indexes, journey matches and a shared path for inspection and highlighting. REJECT greedy traces and demo-only state. A review must explain the exact typed change in a persisted proposal. |
| R02 Archi-Made-Easy | ADAPT snapshot comparison, rule IDs, optional links and fallback checks. Keep bindings and feedback under D05. A modeled alternative cannot prove availability. DEFER quorum, outage scenarios, automatic edits and ADR export because they require new assumptions or write permissions. |
| R03 LikeC4 | ADAPT canonical relationships across views. REJECT a DSL and identity derived from names. A rename or drag must preserve references. |
| R04 Loadline | ADAPT version-bound comparisons to the MongoDB write fence. ADOPT explicit assumptions and repeatability tests. DEFER multi-proposal comparison to protect the baseline review workflow. |
| R05 Breakscale | ADOPT a pure engine and boundary fixtures. ADAPT a small typed inspector. DEFER template libraries. REJECT R04 and R05 traffic, cost and queue predictions because the graph supplies no calibrated runtime data. |
| R06 Depmap | ADAPT sorted traversal and concrete cycle witnesses. REJECT inferred endpoints and merging edges by endpoint pair because both obscure modeling errors. DEFER infrastructure discovery until after delivery. |
| R07 Blast Radius | ADAPT change seeds, rule identifiers and path evidence. Reject excess input before analysis and complete traversal on accepted graphs. REJECT silent depth truncation, code indexing and heuristic confidence scores because they can obscure missing evidence. |

## D11 · Client styling

Use React Flow's distributed base styles and ordinary Vite CSS imports for the application, studio and panels. This supersedes the proposed Tailwind dependency. Existing stylesheets cover the required surfaces without an additional build plugin. Verify keyboard focus, contrast and narrow layouts in browser checks.
