# Task packet template
```yaml
task_id: S05-T02
agent: engine-builder
model: {tier: mid, reasoning_effort: medium}
objective: Implement change-aware dependency propagation
required_context: [AGENTS.md, docs/ARCHITECTURE.md, docs/DOMAIN_INVARIANTS.md, docs/STATE.md]
allowed_files: [packages/engine/src/impact/**, packages/engine/tests/impact/**]
acceptance_criteria: [cycle-safe, direct and indirect impacts, explanation paths, approved rules, deterministic output]
forbidden: [schema changes, API changes, unapproved dependencies, unrelated refactoring]
verification: [unit tests, cyclic fixtures, disconnected fixtures, change-specific fixtures]
review: {continuous: required, critical: required}
handoff: {update_state: true, record_test_results: true}
```
