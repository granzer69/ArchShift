# S0-C critical architecture audit

**Design PASS. Release BLOCKED.** On 16 December 2026 I found no open P0 or P1 design defects for the local single-owner scope. The P2 finding below was corrected and independently rechecked. S1 requires separate authorization. No Git commit exists. The parent confirmed dispatch on gpt-6.3-astra with xhigh effort.

## Finding and recheck

**P2 closed.** Two proposals can have different candidates with equal base, policy, candidate revision and engine version. Both reports can also be read at the same project revision. Delaying the first response until after switching proposals could put the wrong evidence beside the active approval controls. [API line 15](../API_CONTRACTS.md#L15) now requires matching the request's project ID, proposal ID and ETag, and discarding superseded responses. I reread the change and checked the key and [delayed-response case](../TEST_MATRIX.md#L30) with inline Python. Run this in the browser at S9.

## Independent challenges

- **Authority and identity.** [API lines 5–15](../API_CONTRACTS.md#L5) limit access to one trusted machine and one credential. A valid token grants all local owner powers, including self-approval and deletion. Scope child lookups to that owner's project and reject client-supplied state. [Identity rules](../DATA_MODEL.md#L7) prevent a retired ID from silently reconnecting a registration. At S2 and S10 test duplicate authorization headers, foreign parent paths, unsafe fields, origin checks and secret handling. Revisit this design before remote access.
- **Approvals and concurrency.** [Transition guards](../API_CONTRACTS.md#transition-guards) invalidate semantic edits, policy changes, changed bases and obsolete engines. Layout can survive approval because it is excluded from analysis. Merge must preserve live positions for retained nodes. [The revision check](../DATA_MODEL.md#L47) covers even unrelated writes. Two accepted reads at revision N cannot both replace N once the first increments it. A retry must inspect the proposal and versions. At S8 exercise failure before commit, lost response after commit, layout races and size rejection with real storage.
- **Impacts.** [The first hop](../ARCHITECTURE.md#potential-impact-and-evidence) filters by change type. Later hops can reach a previously excluded consumer after cycle re-entry. Retargeting an edge requires separate old and new witnesses. A path joining a removed edge to a newly added edge is invalid. Keep the cycle case from [QA](../handoffs/S0.md#independent-checks) at S5.

## Evidence and limits

Read the constitution, role, S0 packet, PRD, architecture, persistence and REST contracts, decisions, invariants, test matrix, [continuous review](S0-continuous.md), QA handoff and release checklist. Ran inline Python through PowerShell using `python -` in ArchShift. The checks passed.

- Compared the specified multi-source traversal against independent path enumeration for all 3^9 directed three-node graphs with absent, event or API edges, including self-loops and two typed change origins. All 19,683 graphs agreed on shortest distance, origin and edge order. Checked every hop and separately rejected a mixed-snapshot witness.
- Enumerated 512 abstract combinations of base, rules, candidate, engine, approval, blockers, empty diff, project revision and status checks. Only the fully eligible case passed. This models the guards and does not exercise a database.

## Rubric and release recommendation

The design and [P0 traceability](../TEST_MATRIX.md) support maintainability (20), problem solving (15) and documentation (10). No score is awarded. Implementation (25), functionality and testing (10), genuine Code0 usage (15) and owner understanding (5) still need direct evidence. Before release require the complete MERN flow, build and CI, database and browser tests, security and critical reviews, clean-clone setup, final README and demo, 3–5 verified Code0 activities, owner walkthrough and publication approval. Follow the [release checklist](../RELEASE_CHECKLIST.md) and reassess the [deadline](../S0.md#scope-and-time) at each gate.
