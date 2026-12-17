# Implementation walkthrough

## Data flow

An editor change updates local graph state. A saved mutation carries the project ETag. Express checks the token, Host, Origin, body and revision. Zod normalizes and validates graph IDs and relationships. The service works on a private project value, validates the resulting aggregate and atomically replaces the matching revision. A concurrent write causes a conflict and requires reconciliation.

## Analysis

Compare the frozen baseline and proposal by stable IDs, excluding positions. Index incoming edges on each graph separately. Seed immediate consumers according to change and relationship type. Perform two breadth-first searches per side, one using required edges and one allowing optional edges. Choose a required witness when available. Each pass visits a component once, and recorded edges reconstruct the path. Evaluate contracts against the entire candidate. Journey steps and registered tests link to indexed findings.

## Questions to practice

- Why are edges directed consumer to dependency? Reverse traversal locates consumers exposed to a dependency change.
- Why are BASE and CANDIDATE traversed independently? A mixed path could never exist in either snapshot.
- What prevents a stale proposal from overwriting the baseline? Base version, registry revision, analysis binding, approval and the atomic project revision filter.
- Why can an owner approve their own proposal? The local assessment scope is single-owner. Collaborative approval would require a separate authorization design.
- What does an optional path indicate? Conditional exposure in the declared model.
- Why does the project bound its MongoDB document? Embedded history enables a single atomic write and explicit limits preserve headroom.
- What is preserved on a merge? Historical snapshots stay immutable and retained nodes keep the latest baseline layout.
- What happens after an ambiguous storage acknowledgement? Reload proposal and version state before retrying, preserving replay safety.
- How do regression recommendations work? They intersect registered component and journey IDs with report evidence. Humans execute the recommended tests.
- What did external research contribute? See the pinned references and independent adoption matrix.

Practice recreating the example with your own changes, trace a cycle fixture, inspect the merge guard and explain a failing test before submission.
