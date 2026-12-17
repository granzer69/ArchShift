# Context management
Load constitution, relevant PRD and architecture, current state, agent role and task packet; retrieve relevant code, diffs and evidence on demand; older history only as needed. Repository is source of truth.

| Agent | Target active tokens |
|---|---|
| Orchestrator | 15–30k |
| Architect/security | 20–40k |
| Backend/frontend/QA | 10–25k |
| Engine | 15–30k |
| Continuous reviewer | 10–30k |
| Critical auditor | 30–60k |
| Docs/release | 5–15k |

Targets are not model limits. Retrieve more if correctness requires it. Compact/reset after slice, major decision, repetitive work or near usable limit. Write handoff with task, status, objective, completed work, files, decisions, actual commands/results, blockers and next action. New agent reads handoff and relevant files rather than replaying conversation. Parallelise only disjoint file ownership; orchestrator integrates.
