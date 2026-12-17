# Requirements traceability

Source of truth: Frigga Cloud technical assessment email (15 December 2026, original text inspected via Gmail on 17 December) and [PRD](PRD.md). The email requires MERN, practical problem and core workflows, validation/errors, maintainability, testing/debugging, Code0 evidence, public repository and README, reproducible instructions, screenshots/demo, independent understanding and submission within 72 hours. No numerical grade has been issued.

**Evidence key.** E1 = `packages/shared/schema.test.ts`; E2 = `packages/engine/engine.test.ts`; E3 = `server/tests/projects.test.ts`; E4 = `server/tests/qa.test.ts`; E5 = `e2e/workflow.spec.ts`; E6 = `e2e/keyboard-sibling.spec.ts`. Commands and actual outcomes are in [test matrix](TEST_MATRIX.md). Paths below refer to implemented sources. P means `/api/projects/:projectId`, Q means `P/proposals/:proposalId`.

| Requirement | Implementation and user workflow | API | Actual test evidence | Status / limitation |
|---|---|---|---|---|
| FR-001 Project management | App.tsx project list/create/rename/delete, server/src/projects.ts | GET/POST /api/projects; GET/PATCH/DELETE P | E3 CRUD/reopen/deletion; E5 create | VERIFIED, single owner |
| FR-002 Edit components | Studio.tsx inspector, add/remove/drag; packages/shared/index.ts graph | GET/PUT P/architecture, PUT Q | E1 shape and limits; E5 sample edit, E6 keyboard entry | VERIFIED, selectOption used for dropdown automation |
| FR-003 Typed dependencies | Studio.tsx connection builder; shared edge enum and flags | Same graph routes | E1 duplicate/invalid endpoints; E2 typed rules; E6 connect | VERIFIED, eight relationship categories |
| FR-004 MongoDB | projects-store.ts schemas/conditional replace; local.ts persistent helper | All project routes | E3 actual database read/write; E4 BSON limit | VERIFIED, one bounded aggregate |
| FR-005 Isolated proposals | App.tsx proposal list/detail, projects.ts branch | GET/POST P/proposals, GET/PUT Q | E3 freeze/isolation; E5 branch; E6 siblings | VERIFIED, manual rebranch |
| FR-006 Structural/semantic diff | packages/engine/diff.ts, ReportPanel.tsx changes | POST Q/analyze; GET Q/analysis | E2 layout/field/edge changes; E5 semantic result | VERIFIED, declared revision tags |
| FR-007 Direct/indirect impacts | packages/engine/impact.ts, ReportPanel.tsx | Analysis routes | E2 first hop table, optional paths, cycles, disconnected and limits | VERIFIED, potential consequences |
| FR-008 Explainable paths | impact.ts, ReportPanel.tsx trace path, Studio highlight | Analysis routes | E2 orientation and canonical ordering; E5/E6 highlight | VERIFIED, one preferred witness per snapshot/component |
| FR-009 Contracts | RegistryPanel.tsx, findings.ts, cycles.ts | CRUD P/contracts | E2 every rule/severity and SCCs; E3 registry and blockers; E5 cycle | VERIFIED, five configurable rule kinds |
| FR-010 User journeys | RegistryPanel.tsx ordered steps, engine/index.ts matches | CRUD P/journeys, analysis | E2 repeated/missing steps; E5 Checkout | VERIFIED, modeled steps only |
| FR-011 Review/approval | App.tsx transitions, projects.ts guards | POST Q/review, request-changes, approve | E3 changes/approval guards; E5 review/approve | VERIFIED, owner self-review |
| FR-012 Prevent blocked merge | findings.ts; requireUnblocked and status guards; banner and disabled approval | Q/approve, Q/merge | E3 HTTP 409 BLOCKED, E5 cycle gate | VERIFIED |
| FR-013 Merge/version | projects.ts merge; projects-store.ts revision fence | POST Q/merge | E3 competing merges; E4 race, failure/acknowledgement; E5 merge | VERIFIED, atomic bounded replace |
| FR-014 Historical versions | App.tsx history, frozen version schema | GET P/versions, P/versions/:version | E3 freeze and persistence; E5 reload v1/v2 | VERIFIED, snapshots contain graph only |
| FR-015 Baseline isolation | base snapshot cloning, proposal candidate, merge-only semantics | PUT Q, PUT P/architecture, Q/merge | E3 isolation and live layout, E4 layout race | VERIFIED |
| FR-016 Test recommendations | RegistryPanel.tsx, engine/index.ts; ReportPanel.tsx | CRUD P/tests, analysis | E2 mapping; E5 Checkout smoke | VERIFIED, recommendations only |
| FR-017 Blueprint | engine/index.ts, ReportPanel.tsx | Derived analysis | E2 ordered tasks, E5 expandable blueprint | VERIFIED, rule-based actions |
| FR-018 Alternatives | Multiple independent proposals, no dedicated comparison | Existing proposal routes | E6 siblings | PARTIAL, no side-by-side alternative comparison |
| FR-019 Structural failure sim | Out of MVP | None | None | MISSING, deferred |
| FR-020 Export | No export control | None | None | MISSING, deferred |
| FR-021 Preloaded templates | client/src/sample.ts, Load example | Graph route | E5 five components/four edges | PARTIAL, one realistic example rather than library |

## Assessment checklist

| Requirement | Status / evidence |
|---|---|
| Required stack and functional UI/API/persistence | VERIFIED, React/Vite, Express/Node, Mongoose/MongoDB, source above |
| Validation/errors/conventions/test/debug | VERIFIED in scoped tests, with limits in [security audit](SECURITY_AUDIT.md) and [final audit](FINAL_AUDIT.md) |
| Practical problem, core workflow, screenshots, docs and run instructions | VERIFIED locally via README, PRD, demo and evidence |
| Actual Code0 3–5 activities | VERIFIED, three observed extension answers with tests and rejection of incorrect advice in [Code0 evidence](CODE0_EXPERIENCE.md) |
| Public GitHub URL and CI | VERIFIED, public repository and successful first hosted workflow (see STATE) |
| Independent owner explanation | PARTIAL, walkthrough/interview prepared; human proficiency requires demonstration |
| Submission before deadline | BLOCKED, owner-controlled submission |
