# S10 independent security review

**PASS for the local single-owner application, 17 December 2026.** One P1 was fixed and rechecked. No open P0 or P1 findings in the reviewed scope. This review grants no publication or hosting approval.

Reviewed the implementation in the working tree over `38f6dc0`, including the startup correction in `server/src/main.ts`. The reviewer was a separate Codex security subagent. The exact runtime model ID and effort setting were unavailable to the reviewer.

## Finding and recheck

**P1 resolved • Database credentials in startup diagnostics.** The original top-level connection in `server/src/main.ts` allowed an uncaught driver exception to reach stderr. With a synthetic MongoDB URI ending immediately after the credentials separator, the installed driver included the full input in its parse error. This could put credentials into captured terminal output or support logs.

The implementation now catches startup failures and emits a fixed diagnostic at `server/src/main.ts:22–26`. I ran `node --import tsx server/src/main.ts` with a disposable valid-format owner token and the same malformed synthetic URI. The process exited 1, the fixed diagnostic appeared, and the captured output contained neither the URI scheme, test password nor owner token. Keep this case in startup regression coverage.

## Threat model and evidence

The assets are the bearer token, database credentials, project models, approval decisions and version history. D02 assumes a trusted workstation and private MongoDB. Relevant threats include requests from other browser origins, unauthorized local API callers, untrusted model text and malformed or stale commands from an authenticated client.

| Area | Checks and limits |
| --- | --- |
| Browser and API | Both entry points bind to IPv4 loopback. `server/src/app.ts` checks Host and supplied Origin, omits CORS grants, disallows framing and applies no-store. Only GET health is exempt from API authentication. A single fixed-format bearer header is compared with `timingSafeEqual`. |
| Secrets and rendering | `client/src/App.tsx` clears the input and removes session state on sign-out. `client/src/api.ts` sends the token in an authorization header on relative API paths, omits cookies and rejects redirects. Reviewed React rendering uses text values. No raw HTML insertion or browser storage of the token was found. |
| Ownership and input | `server/src/projects.ts` and `projects-store.ts` use validated IDs, explicit commands, owner-scoped filters and embedded parent lookups. Strict shared schemas constrain fields and types. Client objects do not become MongoDB selectors or update operators. API errors use controlled messages. |
| Resource use | JSON is capped at 256 KiB with inflation disabled. Graphs are limited to 64 nodes, 128 edges and 64 KiB BSON. Registries, proposals, versions and the 8 MiB aggregate are bounded. These limits constrain individual requests and projects. The project list and request rate remain uncapped. |
| Approval and races | Approval and merge recompute the report, reject blockers and check current bindings. Merge requires the matching approval. A single conditional replacement checks owner, project revision, current version, rules revision and approved proposal identity and revision. Race and lost-acknowledgement tests exercised this boundary against MongoDB. |
| Packaging | Inspected `package.json`, lockfile, CI workflow, ignore rules, Git file inventory and existing `client/dist`. All 279 dependency entries had npm registry URLs and integrity fields. No local data, caches, environment files or build output appeared in the Git inventory. The existing build had no match for server secret variable names, MongoDB URIs or 64-character lowercase hexadecimal strings. This was a targeted scan of the local build. |

## Verification and handoff

- Ran `npm test -- server/tests packages/shared/schema.test.ts` using Node 22.12.0 and npm 10.9.0. The sandbox denied MongoDB loopback access on the first run. Three tests passed and eleven were skipped due to setup failures. The authorized rerun with loopback access on the updated tree passed all 15 tests across three files, using temporary MongoDB 7.0.24 instances.
- Inspected the Git inventory using `git ls-files -co --exclude-standard`. Checked source and bundle patterns with `rg` and counted lockfile entries with Node. These checks do not establish absence of dependency advisories. No live advisory lookup or independent browser run was performed in this review.
- The local launcher uses a loopback database without per-user authentication. Other processes with database access could bypass application checks. The token grants all owner powers, including self-approval and deletion. Keep the machine and database private. Treat model tags as descriptions and never put secrets in them.
- Before release, recheck the final packaged artifacts and dependency advisories. Reopen the security review for changes to startup diagnostics, authentication, database exposure, write guards or hosting assumptions.
