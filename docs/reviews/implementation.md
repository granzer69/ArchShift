# S1–S9 independent implementation review

**PASS after correction.** Reviewer runtime gpt-6.2-sol, medium effort. Reviewed Git HEAD 38f6dc0 and the implementation working tree, including intent-to-add files and separate untracked source/configuration. No open P0/P1 findings in the reviewed S1–S9 scope. The S10 audit, QA and release gate remain separate.

## Evidence and verification

- Actual Git diff, status and source inspection covered the Express trust boundary, Zod shapes, project revision fence and MongoDB journaled replacement, immutable history, policy guards, proposal transitions, deterministic engine, React UI, tests and CI. The final review snapshot contained 38 diff paths and 8,499 insertions/12 deletions, with additional research and QA artifacts appearing separately. No implementation changes were made by this reviewer.
- Independent `npm test` in the sandbox passed 31 shared/engine tests and skipped 7 project cases after the real MongoDB setup hook timed out at 30 seconds. The parent reported a separate outside-sandbox result of 38/38. Those database passes were not independently observed here.
- Independent `npx tsc --noEmit` returned exit 0 during review. Subsequent changes were checked with source and targeted mock fixtures.
- Inspected the mandatory lifecycle and test coverage. The storage fence, same-element merge guard, candidate cloning and snapshot append were consistent. Engine traversal, optional witness precedence, cycle witnesses, classification checks and regression mapping followed the recorded architecture.

## Findings and rechecks

- **P1, closed — report snapshot race.** Before correction, [client/src/api.ts](../../client/src/api.ts#L95) caught REVISION_CONFLICT created by the ETag guard as a panel error, leaving an older project and proposal onscreen. The same mechanism obscured concurrent stale, merged or semantically edited proposals. Fixed to propagate mismatches, retry the aggregate on stale or invalid transition, and recheck the project tag on ANALYSIS_OUTDATED to distinguish a genuine same-revision engine upgrade. Ran an independent inline `node --import tsx --input-type=module -` mocked-fetch fixture against current `loadView`. All five scenarios passed: newer successful report tag, stale sibling, concurrently merged proposal, concurrent candidate edit, and an engine-upgrade error with an unchanged tag. The first four discarded the old aggregate and loaded the latest; the engine case preserved the current view and surfaced ANALYSIS_OUTDATED. The browser test also injects a mismatched first report tag and asserts a second fetch.
- **P2, closed — missing coverage source links.** [client/src/ReportPanel.tsx](../../client/src/ReportPanel.tsx#L157) originally named recommended tests without linking their component/journey source evidence, and the blueprint omitted the test source link. Source recheck confirmed links target each applicable non-label change, both-side impact evidence, matching journey and the recommendation row for blueprint test tasks.
- **P3 — formatting.** A CRLF-aware diff check during the build showed new blank lines at the ends of RegistryPanel.tsx and workflow.spec.ts. This has no functional effect.

## Handoff

Continue S10 real-database, browser and security audits. Independent implementation review does not establish Code0 use, release readiness or publication approval.
