# S1–S11 execution packets

The competitive engineering directive supersedes the initial S0-only scope. Preserve S0 design except the recorded Phase 4 changes. Work in dependency order within each module. Overlap only disjoint files against the shared contract. Integration and acceptance depend on review, QA and applicable audits. No deployment or publication until owner approval. Reject arbitrary upstream scripts or imported implementation.

| Packet | Exclusive writes | Gate |
|---|---|---|
| S1 | parent, root configuration, shared, server entry, HTTP guards and CI | strict build, schema checks, health |
| S2, S8 | backend-builder, server repository and project routes and API tests | owner-scoped persistence, immutable history, guarded transitions, atomic races |
| S3, S9 | frontend-builder, client | keyboard and graph editing, registry, review, history and stale recovery |
| S4–S7 | engine-builder, packages/engine | complete deterministic reports, both graph sides, optional witnesses and rule checks |
| S10 | QA and reviewers, assigned tests or named reports only | independent negative, real database and E2E tests, security and critical audit |
| S11 | parent, setup, evidence, walkthrough and handoff | fresh clone, owner gates and limitations |

Use TEST_MATRIX for acceptance. Report exact commands and failures. Resolve significant findings before acceptance. Do not credit AI usage without actual Code0 outputs.
