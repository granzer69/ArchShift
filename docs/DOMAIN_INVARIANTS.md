# Domain invariants
- INV-001: Stable unique node IDs
- INV-002: Edges reference existing nodes
- INV-003: Proposal edits never mutate baseline
- INV-004: Immutable historical versions
- INV-005: Cycle-safe termination
- INV-006: Deterministic outputs
- INV-007: Traceable impact explanations
- INV-008: Blocking violations prevent merges
- INV-009: Stale proposals cannot overwrite baseline
- INV-010: No unauthorised project access
- INV-011: Backend enforces rules
- INV-012: Analysis bound to architecture revision
- INV-013: Layout changes are nonsemantic
- INV-014: Model findings are not guaranteed failures

## S0 acceptance examples

The following checks bind the invariants to observable outcomes. See DATA_MODEL, API_CONTRACTS and ARCHITECTURE for exact limits and shapes.

- INV-001–002. Reject duplicate identities, retired ID reuse and dangling edges. Distinct edge types between the same endpoints are valid.
- INV-003–004. Compare graph values after branching, candidate edits and merge. Only working layout may differ from the latest frozen version before merge. Historical positions never change.
- INV-005–007, INV-014. A cycle must terminate. Every hop must exist on its reported side and point to the previous component. Permuting arrays preserves output. Findings describe potential effects only.
- INV-008–012. Only the server can approve a current analysis. Recheck rules at merge. Two writes at one revision produce at most one success. Denied access, validation failures and stale commands leave the document unchanged.
- INV-013. Moving nodes alone produces no semantic diff. Do not let a merge revert a newer baseline layout.
## Additional invariants

- INV-015. Required paths take precedence over conditional paths. Every optional witness contains at least one optional dependency.
- INV-016. Policy checks consider all candidate dependencies, including optional and sensitive flags.
- INV-017. Test mappings participate in registry freshness. Recommendations and blueprint entries reference the current report and do not represent executed tests.
- INV-018. User text must round-trip through BSON without replacement characters caused by isolated UTF-16 surrogate inputs.
