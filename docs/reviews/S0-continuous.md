# S0 continuous review

**Verdict: PASS for the S0 design.** No P0 or P1 defects found in the reviewed snapshot. The separate QA and critical review gates still apply. This review covers S0-R only.

## Evidence

- Extracted the supplied 32-file ZIP into a Python temporary directory and ran the full Git no-index diff against the working tree. Git exit 1 indicated differences. At the review snapshot, 24 kit files still matched byte for byte. The diff covered 23 paths with 325 insertions and 19 deletions, all in documentation and Codex configuration. The Windows CRLF-aware rerun of `git -c core.whitespace=cr-at-eol diff --no-index --check` printed no whitespace defects.
- Cross-checked the API, aggregate schema, architecture, invariants, test matrix, decision log and declared role configuration. Inspected the documented ownership boundary, candidate isolation, stale policy and engine bindings, approval and merge preconditions, and the one-write revision fence. At a shared revision, the first successful replace increments the revision and the second fails its precondition.
- Traced the planned event fixture by hand. For A → B (SYNC_API), B → C (ASYNC_EVENT) and D → C (DATA_READ), a change to C.event seeds B and reaches A via B on each side. D has no admitted first hop. The three-step journey [A,D,A] therefore matches indices 0 and 2. Checked that an edited edge seeds the source on its own side and that cycle handling retains a valid path under the enqueue rule.
- The Markdown and TOML files were the only artifacts reviewed. Application tests, real MongoDB behavior, actual Code0 use and native role registration were outside this evidence.

## Findings

- **P2 — Define the identical candidate save.** [API_CONTRACTS.md lines 53–54](../API_CONTRACTS.md#L53) specify the transitions for a position-only edit and a semantic edit. An identical canonically ordered candidate, including one submitted with reordered arrays, fits neither case. State whether it returns NO_CHANGE or succeeds without mutation. Cover a repeated save while APPROVED so the response and revision behavior stay consistent across client and server.
- **P2 — Give deterministic ordering a wire-level assertion.** [ARCHITECTURE.md lines 33–46](../ARCHITECTURE.md#L33) and [API_CONTRACTS.md lines 63–66](../API_CONTRACTS.md#L63) require deterministic findings and journey indices, with plain-text reasons and actions. During engine implementation assert equality of the full reports on permuted input, including text and index arrays. Keep reason and action construction based on the selected witness and fixed rule metadata.

## Handoff

Merge races, failed acknowledgements, BSON and request bounds, and the browser workflow require runtime verification at later gates. Recheck S0 if identity, authorization, analysis bindings or merge semantics change.


## P2 recheck

Reviewer runtime was gpt-6.2-sol at medium reasoning effort. Both P2 findings are closed at the specification gate. The S0-R verdict remains PASS.

- The API now defines normalized equality, guard ordering, 409 NO_CHANGE and no write for identical saves. The test matrix covers an APPROVED proposal with reordered input and checks the preserved state. [API contract](../API_CONTRACTS.md#L53) and [test matrix](../TEST_MATRIX.md#L28).
- The architecture now defines literal explanations, witness construction and the finding evidence sort key. The API uses those templates and the test matrix checks entire permuted wire reports, including text, paths and index arrays. [Architecture](../ARCHITECTURE.md#explanation-templates), [API contract](../API_CONTRACTS.md#L63) and [test matrix](../TEST_MATRIX.md#L28).

Read the changed clauses and ran three inline Python specification assertions covering equality, explanations and the planned test cases. All passed. Runtime verification remains pending.


## Sibling report recheck

PASS. Two sibling reports can share a binding and ETag after both analyses, because the binding carries neither the proposal ID nor the project revision and both reports can be read from the latest project image. The API now keys pending responses and caches by project ID, proposal ID and ETag. The planned S9 test delivers the first sibling's response after switching to the second and checks that the active evidence and review controls still belong to the second. This was a specification trace. [API contract](../API_CONTRACTS.md#L15) and [test matrix](../TEST_MATRIX.md#L30).
