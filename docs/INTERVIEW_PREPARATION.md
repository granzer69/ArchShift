# Technical interview preparation

Practice answers using the actual project and [implementation walkthrough](IMPLEMENTATION_WALKTHROUGH.md).

| Question | Answer |
|---|---|
| What problem does ArchShift solve? | It previews structural and contract implications of changes to a declared architecture before a reviewed version is created. |
| Why MERN? | React models the interaction, Node/Express expose strict command endpoints and MongoDB stores one bounded project aggregate through Mongoose. |
| Why edges consumer → dependency? | A reverse index retrieves everyone consuming a changed service. |
| How does semantic diff work? | Match stable IDs, compare domain fields and edge semantics, ignore position and input order. |
| Why two searches? | Required-only BFS finds guaranteed modeled dependency routes. All-edge BFS provides a conditional witness where no required one exists. No runtime guarantee is inferred. |
| How do you avoid cycles? | Visited nodes are marked at enqueue; Tarjan SCC separately identifies cycle violations. |
| How do you prove path evidence? | Each edge is read from its own graph snapshot and linked in reverse orientation. Use IDs to disambiguate same-name components. |
| What if a dependency is removed? | BASE analysis retains the old edge so affected consumers remain visible. |
| What keeps results deterministic? | Sorted changes, incoming edge IDs, fixed seed order and a deterministic required-first witness selection. |
| Why one project document? | A merge replaces the bounded aggregate atomically, simplifying concurrency and immutable history. The 8 MiB limit prevents growing indefinitely. |
| What happens if two proposals merge simultaneously? | The revision filter allows one winner; the other receives a conflict or stale proposal response. |
| Why store analysis binding? | It prevents old approvals after candidate, registry, base or engine changes. |
| How are policies enforced? | Server recomputes full candidate findings during approval and merge. BLOCK findings prevent transition. |
| What about client-side validation? | It helps UX; strict shared schemas and server checks establish correctness. |
| What did Code0 contribute? | Explicit Unicode fixtures, a required-path test and delayed sibling assertions. Incorrect suggestions were rejected with independent tests. |
| What is a major fixed bug? | Returning to the Proposals tab during loading used a discarded view; changing to destination.proposalId allowed navigation while keeping report identity checks. |
| How would you deploy safely? | Design TLS, multi-user auth, least privilege, storage operations, telemetry and scaling separately. Present trust model is local single owner. |
| What would you improve next? | More template examples and report export after core verification; calibrating runtime prediction would need real operational evidence. |

Prepare to draw the graph, reproduce a cycle blocker and inspect the atomic merge filter without assistance.
