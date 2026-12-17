# Test matrix and execution evidence
| Area | Cases |
|---|---|
| Graph | duplicate IDs, dangling edges, cycles, disconnected nodes, size limits |
| Diff | add/remove/change, layout-only edits, stable order |
| Impact | typed propagation, removed dependencies, paths, deterministic output |
| Contracts | pass, warning, blocking violation |
| Persistence | save/load, isolation, immutable history, stale/concurrent merge |
| API | invalid input, missing resource, ownership, errors |
| UI | create project, edit, propose, analyze, approve, merge, reload |
Record actual commands, results and evidence; no fabricated passes.

## S0 traceability and required evidence for later slices

| PRD | Gates | Observable acceptance |
|---|---|---|
| FR-001, FR-004 | S1–S2, S10 | Health, build and CI. Create, rename, list, restart, reload and explicitly delete using real MongoDB. Reject missing credentials, foreign origins, injected fields and excessive payloads. |
| FR-002–003 | S3 | Create and connect nodes by mouse and keyboard. Reload every edge type. Recover unsaved edits after a conflict. |
| FR-005–006, FR-015 | S4 | Freeze once on first branch. Mutate a deeply nested tag on one branch. Compare baseline, sibling and history. Reject malformed graphs. Layout alone has empty diff. |
| FR-007–008 | S5 | With A → B (SYNC_API), B → C (ASYNC_EVENT), D → C (DATA_READ), change only C.event. Expect B direct and A indirect via C,B,A. Exclude D. Change only C.schema and expect D alone. Check both sides. |
| FR-009, FR-012 | S6, S8 | Exercise each rule with BLOCK and WARN. A self-loop violates NO_CYCLES. A fallback to the primary does not satisfy REQUIRE_FALLBACK. Change rules after approval and reject stale merge. |
| FR-010 | S7 | Journey [A,D,A] in event example matches first and last positions. Removal reports old evidence and missing steps. |
| FR-011, FR-013–014 | S8–S9 | Request changes, edit, reanalyze and approve. Race two approved branches on one baseline. Exactly one merge commits. Reload all versions. Simulate failed write and lost acknowledgment separately. No duplicate version on retry. |
| All P0 | S9–S11 | Browser walkthrough with keyboard and narrow viewport, API negatives, boundary-size fixtures, real database, clean clone and independent audit. Record commands, environment, results and remaining gaps. |

Letters in fixtures stand for valid distinct IDs. All examples here are specifications. S0 checks are recorded separately.

For S4–S8 compare entire wire reports on permuted inputs, including text, evidence paths and every index array. Resubmit an APPROVED candidate with reordered arrays and identical positions. Expect 409 NO_CHANGE with unchanged revision, timestamps, status and bindings.

At S9, analyze two distinct siblings with equal bindings. Load both at the same project revision. Delay the first report, switch proposals and deliver it last. The active view must retain only the second proposal's evidence and review controls.
## 17 December verification

- Strict TypeScript and production Vite build passed with Mongoose 9.13.6.
- npm test with discovery confined to packages and server/tests passed 43 unique tests, including real MongoDB, schema, engine, rollback, acknowledgement and concurrency fixtures.
- Chrome workflow passed with project creation, saved architecture, registry configuration, proposal analysis, simulated mismatched report ETag, journey and regression evidence, merge, history reload and narrow viewport.
- Independent critical auditor compared the actual engine across 19,683 small directed graphs and reviewed the current data integrity and security controls.
- npm audit --omit=dev reported zero advisories after the Mongoose update. This is a timestamped registry result.
- Dedicated delayed equal-binding sibling and keyboard-only walkthrough remain separate pending coverage. Hosted CI awaits publication.
The additional Playwright scenario was drafted in e2e/keyboard-sibling.spec.ts.pending. The original workflow continued to pass. The new scenario repeatedly hung after keyboard activation of two component additions, including after replacing native select keypresses with selectOption. Runs were interrupted and the scenario is preserved separately for diagnosis, with no pass claimed. At that point it was outside the verified suite. The draft was subsequently superseded by the executed keyboard-sibling.spec.ts regression.

## Code0 and delayed response follow-up

The formerly stalled browser case exposed ambiguous accessible select names and returning to the Proposals tab while its detail view was loading. Explicit labels and destination-based navigation resolved both. With both fixes the production build, 43 unit and integration tests, and two Chrome workflows passed. Two additional Code0-derived tests passed independently (five shared schema cases and 29 engine cases). The sibling scenario uses keyboard activation and typed labels with selectOption for native dropdowns. It simulates an outstanding first report, permits cancellation on navigation and checks evidence isolation. The final return-to-first assertion is part of the verification run.
The final full npm run verify passed 45 Vitest cases across four files and two Chrome workflows, including the return to API sibling. Independent follow-up critical review passed typechecking and all 34 package tests. No full keyboard-only traversal is claimed. 
### Final release audit run

- First run: npm run verify built successfully and 45 Vitest tests passed. Both E2E fixtures failed to start due to port 3000 already in use by the local demo server (EADDRINUSE).
- Corrective action: createApp now accepts a validated port for the exact Host/Origin check, defaulting to 3000. Playwright and its test server fixtures use 3017; production local entry points are unchanged.
- Rerun npm run verify: strict TypeScript and Vite passed; 45/45 Vitest tests in four files passed; two Chrome E2E cases passed (4.9s and 9.5s, total 25.0s).
- Expanded workflow exercised invalid sign-in, empty workspace, saved demo, unsaved draft confirmation and retention/discard, registry, cycle blocker, disabled approval and absent merge, correction, reanalysis, journey mapping, expanded blueprint, approval, merge and history reload. Existing sibling race test exercised using keyboard activation and selectOption for native dropdowns.
- Runtime npm audit (omit dev, JSON) reported zero advisories. Fresh-clone recheck recorded separately in FINAL_AUDIT.
Fresh clone 1156e12: npm ci installed 235 packages; reused cached official MongoDB binary; npm run verify passed 45 tests and both Chrome workflows (27.4s). Independent final critical auditor passed 13 Host/Origin/port checks and matched seven screenshots.
