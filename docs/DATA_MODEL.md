# Data model | S0 design

One MongoDB `projects` document per project. Use strict Mongoose schemas with explicit fields, no extra subdocument IDs, generic metadata, automatic version key or implicit casts from client data. Validate strict JSON shapes before mapping and validate the full resulting aggregate before writing. Below, `?` means optional, `[]` means array and all other fields are required.

## Shared types

- ID is a canonical lowercase UUIDv4. The server generates resource IDs. The editor generates node and edge IDs once. Require uniqueness across all registry lists and across nodes and edges in each graph. Graph identities are scoped to a branch until merged. A retained ID means the same entity, even when edited. Reject a node ID becoming an edge ID or vice versa. Forbid recycling IDs absent from the base but present in older versions. Before v1 there is no version history, so check outstanding registry references before removal.
- Times are server UTC dates, ISO 8601 with milliseconds on the wire. Counters are nonnegative safe integers. Reject overflow. Strings are trimmed Unicode text without controls, 1–80 code points unless otherwise specified. Render as plain text. Enums use exact spelling.
- `Graph = {nodes: Node[], edges: Edge[]}`, at most 64 nodes, 128 edges and 64 KiB serialized BSON. Canonicalize each array by ascending ID. Empty graphs allowed.
- `Node = {id, kind, label, position: {x,y}, metadata: {api?,event?,schema?,capacity?,auth?,config?}}`. Kind is FRONTEND, SERVICE, DATABASE, QUEUE, CACHE or EXTERNAL. Coordinates are finite numbers in [-10000,10000]. Metadata values are text tags up to 40 code points describing model revisions, never credentials or executable configuration. Missing differs from present.
- `Edge = {id, source, target, type, optional, sensitive}`. Both flags are booleans. Normalize omissions to false before comparison or storage. Both endpoints must exist in this graph. Source consumes target. Reject duplicate (source,target,type) tuples regardless of flags. Allow parallel distinct types and self-loops, including for cycle checks. Edge types and engine semantics are defined in [architecture](ARCHITECTURE.md).

## Project aggregate

```text
Project  = {_id, ownerId, name, revision, currentVersion, rulesRevision,
            baseline: Graph, contracts: Contract[], journeys: Journey[], tests: RegressionTest[],
            proposals: Proposal[], versions: Version[], createdAt, updatedAt}
Version  = {version, snapshot: Graph, proposalId: ID|null, createdAt}
Proposal = {id, title, baseVersion, rulesRevision, candidate: Graph,
            revision, status, analysis: Binding|null, approval: Binding|null,
            feedback: text|null, createdAt, updatedAt}
Binding  = {baseVersion, rulesRevision, proposalRevision, engineVersion}
```

- `_id` maps to public `id`. Owner is the server constant `local`. Project revision starts at 1 and advances once per successful mutation. Initial version and rules revision are 0. Start with empty arrays and graph. Only registry changes advance rules revision. Index on unique `_id` and compound `{ownerId:1, updatedAt:-1, _id:1}` for listing. Always scope queries by owner, then locate embedded objects within that project. No global lookup by proposal ID.
- The working baseline is editable at version 0. First proposal creation freezes the baseline as v1 with null proposalId in the same write. Thereafter versions are contiguous and append-only. The live baseline equals the latest snapshot except positions. Never return shared mutable references or update old snapshots. A version preserves architecture only. Rules, journeys and past reports are outside version history.
- Each proposal starts DRAFT at revision 1, copied by value from baseline with current version and rules revision, null bindings and feedback. Revision counts semantic candidate edits only. Title fixed. Feedback is a change request of 1–500 code points. Engine version is a server integer starting at 1, bumped on any result-affecting engine change. Store bindings only, regenerate reports on demand. See [API](API_CONTRACTS.md) for states and guards.

## Registry

Each contract has `{id,name,severity,kind}` plus exactly the fields in its row. Severity is BLOCK or WARN. At most 16 contracts, 16 journeys and 32 tests.

| Kind | Additional fields | Candidate violation |
|---|---|---|
| FORBIDDEN_DEPENDENCY | source, target, type? | Matching directed edge, any type if omitted |
| NO_CYCLES | none | A cyclic strongly connected component using any edge types |
| NO_FRONTEND_DATABASE | none | Any direct FRONTEND → DATABASE edge |
| NO_SENSITIVE_EXTERNAL | none | Any sensitive edge with an EXTERNAL source or target |
| REQUIRE_FALLBACK | source, target | A SYNC_API edge from source to target exists without an outgoing FALLBACK from source to a distinct third node |

`Journey = {id,name,steps: ID[]}`. Steps are 1–32 ordered component visits. Repetition is allowed. Steps do not assert edges. New or replaced entries must resolve all references against the current baseline. REQUIRE_FALLBACK uses distinct source and target. Before v1 reject removals that strand a registration. After v1 keep registrations unchanged across merges. References to removed nodes produce separate WARN findings for human maintenance, even on a BLOCK contract. A rule about a missing edge cannot match. Retired IDs stay reserved. Do not silently rewrite or drop a registration.

`RegressionTest = {id,name,componentIds: ID[],journeyIds: ID[]}`. Require 0–32 distinct current baseline components and 0–16 distinct registered journeys, with at least one reference overall. Store each array in ascending ID order. Reject deletion of any referenced journey with IN_USE. Tests follow the same registration, invalidation and unresolved component rules. Store only mappings, never executable commands, results or sensitive payloads.

## Write integrity and limits

Read one owner-scoped project. Check the caller's project revision. Apply the command to a private copy. Revalidate identities, references, bindings, version sequence, limits and allowed delta. Cap at 64 lifetime proposals, 65 versions and 8 MiB BSON per project including history. Measure the exact persisted representation. Reject excess before writing. Capacity can end further edits early. Never evict history.

For existing projects issue one acknowledged, journaled conditional replacement with filter `{_id, ownerId, revision: expected}`, incremented revision and no upsert. Every writer uses this fence, including layout and policy edits. Merge additionally matches currentVersion, rulesRevision and the same proposal's ID, revision and APPROVED status via one $elemMatch. Bindings are checked on the fenced read. Replace baseline, append the next immutable snapshot and mark the proposal MERGED together. No intermediate writes or client-supplied MongoDB operators. A zero match is a conflict. On uncertain acknowledgement re-read before retry. Never blindly replay.

Project deletion uses the same owner and revision fence for one hard delete including all versions and proposals, after explicit UI confirmation. No scoped history deletion. Test limits at and over the boundary, invalid references, competing writers, lost responses, failed writes, post-merge reload and unchanged older snapshots against real MongoDB.
