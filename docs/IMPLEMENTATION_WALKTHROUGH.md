# Implementation walkthrough

## System architecture

```mermaid
flowchart LR
  U[Owner in browser] --> UI[React and React Flow]
  UI -->|REST and If-Match| API[Express validation and commands]
  API --> Z[Shared Zod schemas]
  API --> E[Pure TypeScript engine]
  API --> M[Mongoose project repository]
  M --> DB[(MongoDB)]
```

Client App.tsx handles token, navigation, commands and drafts. Studio.tsx provides the graph canvas and inspector. RegistryPanel.tsx edits rules, journeys and tests. ReportPanel.tsx renders evidence. api.ts reads an aggregate through matching revision tags and rejects stale or unrelated responses. Express routes in server/src/projects.ts accept domain commands. projects-store.ts validates and replaces the project aggregate.

## Database and API

Each project is one MongoDB document with ownerId, name, revision, currentVersion, rulesRevision, baseline, contracts, journeys, tests, proposals and versions. An embedded proposal carries candidate, base version, rules revision, revision, state, analysis/approval bindings and feedback. Versions have an immutable graph snapshot and proposal ID. A single conditional replacement ensures consistency without requiring a replica set. The repository checks normalized structure, historical identities, limits and binding integrity before persistence.

REST endpoints follow the project hierarchy. Read methods return project ETags; writes require If-Match. Create, graph editing, proposal review and merge are explicit commands. See [API contracts](API_CONTRACTS.md). Errors include controlled code/message, 400 for invalid input, 401 unauthenticated, 404 missing/foreign, 409 prohibited transitions or blockers and 412 conflicting revisions.

## Algorithms

Semantic diff indexes nodes and edges by ID. It compares kinds, labels, fixed metadata tags, direction, edge types and optional/sensitive flags. It omits layout and array order. Split graph additions/removals and updates across BASE and CANDIDATE for evidence.

Incoming edges index consumers. First reverse hop is filtered by change type. Each side runs BFS over required edges then over all edges. A required witness wins even when longer; the subsequent hops may use all types. Visited components terminate traversals. Sorted IDs and seed order provide deterministic selection. Predecessors reconstruct an oriented path with source change, side, depth, edge types and action. Tarjan SCC identifies cycles, and deterministic BFS reconstructs a directed cycle witness. Contracts match all candidate relationships; BLOCK forbids approval/merge and WARN remains advisory. Journeys and regression mappings intersect changed or impacted IDs and link reports to source evidence.

For V nodes, E edges, C contracts and R total registered references, indexing is linear; sorting O((V+E) log(V+E)); each bounded BFS O(V+E) before witness materialization, which can consume O(V²) time/space. Contract scans O(C(V+E)) before finding sorting. Mapping O(R + returned matches). Actual limits are documented in [data model](DATA_MODEL.md).

## Authentication and concurrent merge protection

Local server binds to 127.0.0.1:3000 with strict Host/Origin. A 32-byte random hex token is compared in constant time. Project reads filter owner. The client keeps the token in memory. Merge requires APPROVED, analysis and approval bound to base/rules/candidate/engine, no blocking findings and a matching aggregate revision. The atomic update matches owner, revision, proposal, base and rules. The winner appends one snapshot and advances baseline. The loser gets conflict. Existing nodes preserve the latest live layout.

## Tests and fixes

Vitest pure fixtures cover typed propagation, cycles, graph permutation, required vs optional, identity, rules, regression and boundaries. Supertest uses actual temporary MongoDB to verify API, isolation, invalid transitions, races, failed writes and lost acknowledgements. Playwright runs full user workflows and delayed sibling reports. Earlier fixes include redacting startup database diagnostics, Unicode surrogate/control validation, raw-ID evidence for same-label retargets, consistent ETag reload and destination-based proposal navigation while loading. See [test matrix](TEST_MATRIX.md) and [Code0 evidence](CODE0_EXPERIENCE.md).

Trade-offs: single owner, bounded aggregate, deterministic one-witness explanation, manual rebranching after staleness, no simulation of production behavior. See [limitations](LIMITATIONS.md).
