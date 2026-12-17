# PRD — ArchShift
**Know the impact before you ship.** Architectural Change Intelligence: pull requests for system architecture. Target users: software engineers, architects and technical leads.

## Problem and solution
Feature additions can introduce dependencies, compatibility risks, architectural violations and missed regression tests. Model a baseline, branch a feature proposal, edit it, compute explainable semantic differences and impacts, check contracts, review and merge a new immutable version. Findings depend on supplied models; they are not runtime predictions.

## Assignment requirements
Mandatory MongoDB, Express, React, Node; practical problem, core workflows, functional UI/API/persistence, validation, error handling, clean architecture, testing and debugging, known limitations. Public GitHub README with description, features, stack, architecture, setup/run, screenshots or demo and 3–5 genuine Code0 activities with independent verification and outcomes. Deadline: 72 hours from email receipt; confirm exact timestamp. Rubric: implementation 25, maintainability 20, problem solving 15, AI usage 15, functionality/testing 10, documentation 10, independent understanding 5.

## Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-001 | Project management | P0 |
| FR-002 | Edit architecture components | P0 |
| FR-003 | Typed dependencies | P0 |
| FR-004 | MongoDB persistence | P0 |
| FR-005 | Isolated feature proposals | P0 |
| FR-006 | Structural and semantic diff | P0 |
| FR-007 | Direct and indirect potential impacts | P0 |
| FR-008 | Explainable impact paths | P0 |
| FR-009 | Architecture contracts | P0 |
| FR-010 | Affected registered user journeys | P0 |
| FR-011 | Review and approve proposals | P0 |
| FR-012 | Block merge on violations | P0 |
| FR-013 | Merge into new version | P0 |
| FR-014 | Inspect historical versions | P0 |
| FR-015 | Preserve baseline isolation | P0 |
| FR-016 | Regression test mapping | P1 |
| FR-017 | Implementation checklists | P1 |
| FR-018 | Alternative comparison | P1 |
| FR-019 | Structural failure simulation | P1 |
| FR-020 | Export review reports | P1 |
| FR-021 | Preloaded templates | P1 |

## Nonfunctional requirements
Strict TypeScript; validated inputs; consistent errors; cycle-safe deterministic traversal; immutable history; stale merge protection; responsive accessible UI; secret protection; reproducible setup; automated tests and CI; documented assumptions; independently explainable code.

## Scope exclusions
No live monitoring, actual traffic simulation, cloud cost prediction, arbitrary natural-language architecture generation, Kubernetes orchestration or enterprise collaboration. P1 only after P0 passes; reduce scope if deadline threatens delivery.

## Example
Add notifications to e-commerce: branch baseline, add service and event dependencies, inspect diff, trace affected order journeys, check forbidden dependencies, review tests, approve and merge. Baseline remains unchanged until merge.
