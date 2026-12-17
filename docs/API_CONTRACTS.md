# REST contracts | S0 design

## Trust boundary

Bind Express to `127.0.0.1:3000`, serve the built client there and allow only that exact Host. Reject any supplied Origin other than `http://127.0.0.1:3000`. Disable CORS, proxy trust and cross-origin framing. Keep MongoDB private to the host. This mode assumes a trusted local machine and excludes remote deployment.

Except for `GET /api/health`, require exactly one `Authorization: Bearer <token>` on all API requests. Provision `ARCHSHIFT_OWNER_TOKEN` server-side as 32 random bytes encoded as 64 lowercase hex digits. Fail startup if missing or malformed. Check format and compare fixed-length bytes in constant time. A valid token maps to owner `local`. Type or paste it into the UI, keep only in memory and clear on sign-out. Never expose secrets in bundles, URLs, logs, errors or committed files. No cookies or user registration. Use owner-scoped reads and writes, hide foreign resources as missing. Apply `Cache-Control: no-store` to API responses.

## Conventions

Paths below use `P = /api/projects/:projectId` and `Q = P/proposals/:proposalId`. Types refer to the [data model](DATA_MODEL.md). Validate path IDs, positive decimal version numbers and strict object keys. Reject unexpected query parameters, unsafe keys, body data on bodyless operations and unknown or server-managed fields. Accept only uncompressed UTF-8 JSON with `Content-Type: application/json` for bodies, at most 256 KiB. GET and DELETE are bodyless. Use `{}` for empty commands.

Return JSON directly with status 200, 201 on creation or 204 without a body on deletion. Every single-project response including child resources carries `ETag: "N"` for project revision N, except deleted projects. Every mutation under P requires the exact strong `If-Match: "N"` from the loaded project. No wildcard, multiple or weak tags. Check the revision and enforce it again in the atomic write. Reload and reconcile local changes after conflict. Never substitute a newer tag and silently resubmit.

Read each response and its tag from one aggregate image. Anchor a view with GET P. Combine baseline, proposal, registry, versions and report only when all responses have the same project ID and tag. Key pending proposal responses and cached reports by (projectId, proposalId, ETag), using both IDs from the request path. Capture the view tag at dispatch and check the response tag before combining reads. Discard superseded responses. If the user switches proposals while a request is in flight, reject the sibling's response even when its tag and analysis binding match. On a revision mismatch discard the mixed view and reload. Keep unsaved inputs tied to their original revision until the owner reconciles them. After any write invalidate related views and read a consistent set again.

Before first branch show the baseline being frozen, explain the loss of direct semantic editing and require explicit confirmation. Before a registry mutation preview the exact edit and list open proposals it will make stale. Require explicit confirmation when any are affected. Use the preview's revision for the write. A conflict requires a fresh preview and renewed confirmation.

## Routes

Project reads use `Summary = {id,name,revision,currentVersion,rulesRevision,createdAt,updatedAt}`. `ProposalView` is Proposal plus computed `stale`. For open proposals this is true if the base version or rules revision differs from the project. Merged proposals remain terminal and readable. `VersionInfo = {version,proposalId,createdAt}`.

| Method and path | Input | Result |
|---|---|---|
| GET /api/health | — | `{status:"ok"}` if DB reachable, otherwise 503 |
| GET /api/projects | — | Summary[] by updatedAt descending then ID ascending |
| POST /api/projects | `{name}` | Summary |
| GET P | — | Summary |
| PATCH P | `{name}` | Summary |
| DELETE P | — | 204, irreversible project deletion |
| GET P/architecture | — | Graph |
| PUT P/architecture | Graph | Saved Graph. After v1 only positions may differ |
| GET P/versions | — | VersionInfo[] newest first |
| GET P/versions/:version | — | Version with frozen snapshot |
| GET P/contracts or P/journeys | — | Contract[] or Journey[] by ID |
| POST P/contracts or P/journeys | Corresponding entry without id | Created entry |
| GET P/contracts/:id or P/journeys/:id | — | Entry |
| PUT P/contracts/:id or P/journeys/:id | Full entry without id | Replaced entry retaining ID |
| DELETE P/contracts/:id or P/journeys/:id | — | 204 |
| GET P/tests | — | RegressionTest[] by ID |
| POST P/tests | RegressionTest without id | Created entry |
| GET P/tests/:id | — | RegressionTest |
| PUT P/tests/:id | Full RegressionTest without id | Replaced entry retaining ID |
| DELETE P/tests/:id | — | 204 |
| GET P/proposals | — | ProposalView[] excluding candidate, newest created first then ID |
| POST P/proposals | `{title}` | ProposalView branched from live baseline |
| GET Q | — | ProposalView |
| PUT Q | `{candidate:Graph}` | Updated ProposalView |
| POST Q/analyze | `{}` | `{proposal:ProposalView,report:Report}` |
| GET Q/analysis | — | Report regenerated for a current analyzed binding |
| POST Q/review | `{}` | ProposalView |
| POST Q/request-changes | `{feedback}` | ProposalView |
| POST Q/approve | `{}` | ProposalView |
| POST Q/merge | `{}` | `{proposal:ProposalView,version:VersionInfo}` |

## Transition guards

For `PUT P/architecture` and `PUT Q`, validate the graph, check the project revision and reject stale or terminal proposal writes before testing equality. Compare against the saved baseline or that proposal's saved candidate respectively, including positions. Compare normalized values by ID, ignoring object key order and node or edge array order. Identical saves return **409 NO_CHANGE** without writing. Timestamps, revisions, bindings and status remain unchanged. Movement alone counts as a layout save. Reverting a semantic change to the base is a semantic edit even when the resulting diff is empty.

1. Reject every proposal write on MERGED or stale. A registry create, change or delete advances rulesRevision once. Reject identical registry replacements as NO_CHANGE. Stale proposals retain their prior state for inspection only. Branch again from current baseline and manually reapply intended edits. No force merge. A project rename or layout change alone never makes a proposal stale.
2. A position-only candidate save preserves status, bindings, feedback and candidate revision. Every semantic save, including from CHANGES_REQUESTED or APPROVED, increments proposal revision, clears both bindings and returns to DRAFT. Retain last feedback until resubmission for review.
3. Analyze from DRAFT or ANALYSED. An outdated engine binding also permits reanalysis from IN_REVIEW or APPROVED. Compute from server data, replace analysis with the current binding, clear approval and enter ANALYSED. Report retrieval requires a nonstale, unmerged proposal and exact current analysis binding. Engine upgrades invalidate earlier decisions even if statuses remain visible.
4. Review requires ANALYSED, a matching binding and nonempty semantic diff. Enter IN_REVIEW and clear prior feedback. Request changes from IN_REVIEW with feedback. Enter CHANGES_REQUESTED and clear both bindings. A semantic edit is required to return to DRAFT.
5. Approve from IN_REVIEW and merge from APPROVED only. At both steps verify current analysis binding and recompute the full report. Require a nonempty diff and zero BLOCK findings. Approval copies the binding into approval. Merge also requires exactly matching approval. Preserve current baseline positions for retained nodes, use candidate positions for additions and commit in one [conditional write](DATA_MODEL.md). A replay cannot create another version. After a lost response read Q and the version list before deciding whether to retry.

## Report

Return `{binding:Binding,changes,impacts,findings,journeys,regressions,blueprint}` with arrays in [engine order](ARCHITECTURE.md). All indices are zero-based. Use the exact [explanation templates](ARCHITECTURE.md#explanation-templates) for reason and action. Use IDs into the two graphs to avoid repeating entire objects.

- Change is `{entity:"NODE"|"EDGE",id,kind,field,operation,before,after}`. Field is a node field path, or `"*"` for a whole node or edge. Operation is ADD, REMOVE or UPDATE. Values are the corresponding semantic field or object excluding position, null for absence.
- Impact is `{side,componentId,changeIndex,distance:"DIRECT"|"INDIRECT",nodeIds,edgeIds,types,optional:boolean,ruleId,reason,action}`. Ordered IDs and types reconstruct the witness. Reason and action are plain text.
- Finding is `{registrationId,code,severity,componentId,changeIndex:number|null,ruleId,nodeIds,edgeIds,reason,action}` with contract kind or MISSING_REFERENCE as code. IDs identify the candidate evidence or missing nodes. Use an empty array for inapplicable edges.
- Journey result is `{journeyId,matches:[{stepIndex,changeIndices,impactIndices,missing}]}`. Include a match for an unresolved step even when it lacks diff evidence. Omit journeys with no matches. Return every applicable index in ascending order.
- Regression recommendation is `{testId,componentIds,journeyIds}`. Matched IDs link to changes, impacts and journey results. Recommendations convey relevance only.
- Blueprint task is `{ruleId,action,changeIndex:number|null,findingIndex:number|null,testId:ID|null}` with exactly one non-null reference. Generate this report section after core analysis. It has no independent write, status or execution endpoint.

## Failures

Use `{error:{code,message,details?:[{path,reason}]}}` with safe human-readable text, no raw inputs or stack traces. Failed validation, guard or computation causes no write.

| HTTP | Code |
|---|---|
| 400 | INVALID_INPUT including malformed JSON, bad tag or invalid graph |
| 401 / 403 / 404 | UNAUTHENTICATED / FORBIDDEN (host or origin) / NOT_FOUND |
| 409 | STALE_PROPOSAL, ANALYSIS_OUTDATED, INVALID_TRANSITION, BASELINE_LOCKED, BLOCKED, NO_CHANGE, IN_USE or CAPACITY_EXCEEDED |
| 412 / 428 | REVISION_CONFLICT including a lost write race / REVISION_REQUIRED |
| 413 / 415 | PAYLOAD_TOO_LARGE (request or graph) / UNSUPPORTED_MEDIA_TYPE |
| 500 / 503 | INTERNAL_ERROR / STORAGE_UNAVAILABLE including uncertain acknowledgement |

Exercise every route with valid and invalid inputs. Cover missing and foreign IDs, wrong parent paths, rejected origins and tokens, stale tabs, forged analysis and status, each invalid transition, engine upgrades, policy changes, competing approvals and merge replay.
