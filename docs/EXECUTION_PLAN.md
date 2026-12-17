# Continuous development
Define criteria → architect if needed → mid builder → independent mid reviewer → fix/re-review → mid QA → high critical audit when required → docs/state → accept → next authorised slice. Stop on blockers. Critical audit for schema, auth, algorithms, propagation, merge/versioning and release; routine UI/docs need mid review.

| Slice | Owner | Deliverable / gate |
|---|---|---|
| S0 | Architect + orchestrator | Specification, schemas, contracts, invariants; critical architecture review |
| S1 | Backend + frontend | MERN foundation, shared types, CI; health and build |
| S2 | Backend | Project persistence; database and ownership tests |
| S3 | Frontend | Architecture studio; save/load workflow |
| S4 | Engine + backend | Proposal isolation and semantic diff; critical audit |
| S5 | Engine | Typed impact and explanations; high algorithm audit |
| S6 | Engine + backend | Contracts; negative tests |
| S7 | Engine + frontend | Journey and optional regression mapping; traceability |
| S8 | Backend | Lifecycle/versioning; critical consistency audit |
| S9 | Frontend + backend | Integrated review workflow; E2E |
| S10 | QA + security | Hardening; independent security review |
| S11 | Release + docs | README/demo/Code0 evidence; highest-model audit and human approval |

Confirm deadline; prioritise complete P0 workflow, cut P1 before compromising verification. Reserve time for actual Code0 sessions and fresh-clone checks.
