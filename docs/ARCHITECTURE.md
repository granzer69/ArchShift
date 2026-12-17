# Architecture | S0 design

P0 is a local, single-owner MERN modular monolith. The owner can self-review. This gives an explicit decision trail without independent human authorization. The application models possible effects of declared dependencies. It cannot infer compatibility or predict outages.

## Boundaries

- `client/` uses React, Vite, React Flow, its base stylesheet and project-authored CSS for the application, studio and panels. Keep unsaved graph edits local. Show validation, stale state, recovery actions, evidence paths and blocking findings. Offer keyboard-accessible forms and text equivalents for graph actions and results.
- `server/` uses Express on Node. Serve built assets and REST from one loopback origin. Authenticate before project access. Map validated requests to explicit commands. Application services enforce domain transitions and call a single Mongoose project repository. [API contracts](API_CONTRACTS.md) define access and errors. [Data model](DATA_MODEL.md) defines atomic writes and limits.
- `packages/shared/` holds strict Zod wire schemas, types and constants. `packages/engine/` depends only on domain types and contains pure deterministic validation, diff, impact, rule and journey functions. Use strict TypeScript throughout. No UI, time, network or DB dependencies in the engine. Only server computations can authorize transitions.

## Semantic diff

Compare the frozen base snapshot with the candidate by ID. Ignore input ordering and positions. Emit ADD_COMPONENT or REMOVE_COMPONENT once per unmatched node. For retained nodes emit one change per differing field (including unset tags). Kind maps to KIND_CHANGE, label to LABEL_CHANGE, and metadata keys map as below. For edges emit DEPENDENCY_CHANGE with operation ADD, REMOVE or UPDATE for a new, missing or edited edge. Preserve both endpoint and type values for updates. Removing a node requires explicit removal or redirection of all incident edges in the submitted graph.

| Change | First reverse hop may use | Suggested check |
|---|---|---|
| api → API_CONTRACT_CHANGE | SYNC_API, FALLBACK | Consumer request and response compatibility |
| event → EVENT_SCHEMA_CHANGE | ASYNC_EVENT | Subscriber deserialization and replay |
| schema → SCHEMA_CHANGE | DATA_READ, DATA_WRITE, CACHE | Readers, writers and cache invalidation |
| auth → AUTH_CHANGE | AUTH, SYNC_API | Credentials and authorization paths |
| capacity → CAPACITY_CHANGE | all | Load and queue limits |
| config → CONFIG_CHANGE, KIND_CHANGE | all | Integration assumptions |
| ADD_COMPONENT, REMOVE_COMPONENT | all | Wiring and replacement dependencies |
| LABEL_CHANGE | none | Display references only |
| DEPENDENCY_CHANGE | Start at the edge consumer | Wiring, retries and fallback behavior |

All means SYNC_API, ASYNC_EVENT, DATA_READ, DATA_WRITE, AUTH, CACHE, FALLBACK and DEPLOYMENT. Every edge points consumer → dependency. An ASYNC_EVENT subscriber depends on its publisher or modeled broker. FALLBACK means a consumer depends on an alternative. DEPLOYMENT means a component depends on a deployment prerequisite.

The Phase 4 directive adds two semantic edge flags. Changing either emits DEPENDENCY_CHANGE. An optional relationship may be unused. A sensitive relationship declares sensitive data handling without storing any data samples. Neither flag exempts an edge from policy evaluation.

## Potential impact and evidence

1. Index incoming edges separately in BASE and CANDIDATE. Analyze additions on CANDIDATE, removals on BASE and updates on both. Never join hops across snapshots. This preserves consumers of deleted components and the old source of a retargeted edge.
2. For each non-label node change, seed eligible immediate consumers using the table. For each changed edge, seed its source using that specific edge as evidence, regardless of type. The target alone does not imply a consumer impact. Seeds have depth 1. The path starts at the dependency and walks in reverse, so each stored edge targets the preceding node. Keep changed nodes in the diff even with no consumers.
3. Per side, perform two independent multi-source breadth-first searches. The first excludes optional edges at every hop including seeds. The second allows all edges. In both, sort depth-1 seeds by (change index, edge ID), then visit incoming edges in ascending ID order. After the first hop allow every type because a consumer's behavior may itself change. Mark a component on enqueue and skip revisits within that search. Keep the first search's shortest witness if present, otherwise the second's shortest witness and mark it optional. This prioritizes a required path over even a shorter conditional one. Cycles may expose a changed component as its own dependent. A selected depth of 1 is DIRECT, larger depths INDIRECT. Show one witness per side and component, never claim exhaustive causes.
4. For each journey return every step index whose ID is a non-label changed node or an impacted component on either side. Link each match to its diff or impact evidence. Report missing candidate steps even after the original removal. Do not infer that the journey must fail.

Sort changes by entity (NODE before EDGE), ID and field, then impacts by side (BASE first) and component ID. Use ordinal ASCII ordering on IDs and enum keys. Sort journey results by journey ID and step index. No locale, random, clock or input-order tie breakers.

## Contracts and bounds

Evaluate every [contract](DATA_MODEL.md) on the entire candidate, including pre-existing violations. Emit one finding per matching edge or cyclic strongly connected component, with severity, evidence and corrective action. Use Tarjan's algorithm in sorted node and edge order. Include singleton self-loops. For each cyclic component show its smallest internal edge plus a shortest directed return path within the component (BFS by edge ID). Return one warning per unresolved registry entry with its missing IDs. Sort by registration ID, finding code and first evidence ID. BLOCK prevents approval and merge. WARN is visible and nonblocking.

For V nodes and E edges, sorting costs O((V+E) log(V+E)). Fixed metadata keys bound seed generation by O(V+E) before sorting. Each search visits each node at most once. Paths cost O(V²) total space and time to materialize per side. Contract evaluation costs O(C(V+E)) for C contracts with indexed changes and disjoint cycle searches per rule, before sorting findings. Journey and test matching cost O(total references plus returned matches) using indexed evidence. Bound all inputs per data model and reference IDs in reports. Fail closed on analysis errors. Never truncate checks to accept a merge.

## Explanation templates

Use the following literal plain text, substituting raw IDs and enum values for braces. Render names separately in the UI. For an impact, `kind` and `id` come from the change at changeIndex. Build `path` from nodeIds[0], appending ` <-[TYPE]- NODE` for each successive edge type and next node ID. For each hop i, edgeIds[i] identifies the edge from nodeIds[i+1] to nodeIds[i] on the reported side. The final node is componentId.

- Impact ruleId is `IMPACT.{kind}`. Reason is `{kind} on {id} may affect {componentId} via {path} in {side}.` For an optional witness append ` This path depends on optional behavior.`
- Impact action is the exact Suggested check cell for that change kind, without added punctuation.

For a single offending edge use nodeIds = [source,target] and edgeIds = [edge ID]. For cycles list nodes and edges in forward witness order, repeating the starting node at the end. Build `cycle` by joining those node IDs with ` -> `. For MISSING_REFERENCE use distinct missing node IDs in ascending order, joined with `, ` for `missing`, and no edge IDs. Sort findings with the first edge ID as the evidence key, falling back to the first missing node ID.

| Code | Reason | Action |
|---|---|---|
| FORBIDDEN_DEPENDENCY | `{source} depends on {target} through forbidden edge {edgeId}.` | `Remove the edge or route through an allowed dependency.` |
| NO_FRONTEND_DATABASE | `Frontend {source} accesses database {target} directly.` | `Route database access through a service.` |
| NO_SENSITIVE_EXTERNAL | `Sensitive edge {edgeId} involves an external component.` | `Remove the transfer or keep sensitive data inside the system.` |
| REQUIRE_FALLBACK | `{source} has no alternative for its call to {target}.` | `Add a FALLBACK edge to a different third component.` |
| NO_CYCLES | `Dependencies form a cycle along {cycle}.` | `Remove or redirect a dependency in the cycle.` |
| MISSING_REFERENCE | `Registration {registrationId} references missing components {missing}.` | `Update or remove the registration.` |

Finding ruleId is `CONTRACT.{code}`. Use nodeIds[0] as componentId. Link the first applicable change in diff order to changeIndex. Applicable changes are additions or edits to witness edges, KIND_CHANGE enabling a kind restriction, removal of a missing node, or removal or retargeting of a previously valid fallback from the same source for REQUIRE_FALLBACK. For an inherited violation with no applicable change use null and show “Existing condition”. Never attribute it to an unrelated edit.

## Regression and implementation guidance

Recommend a registered test once when it covers any non-label changed node, impacted component or matched journey. Intersect each registration with those sets, preserving ascending ID order and returning only matching references. Sort recommendations by test ID. Link to existing evidence in the report. Never execute tests or display recommendations as passed.

Generate the blueprint in three groups, each in source array order. Each task references its source in the same report. Use `CHANGE.{kind}` with the Suggested check text for each change, the finding's ruleId and corrective action for each finding, then `REGRESSION.RUN` with `Run registered test {testId}.` for each recommendation. Display source details alongside each action. The blueprint is guidance and does not set approval or merge state.

## Verification gates

Use Vitest fixtures for every first-hop inclusion and exclusion, isolated changes, old and new edge sources, disconnected graphs, equal-length paths, cycles, self-loops, repeated steps, warnings and blocking rules. Assert identical reports after input permutation, valid path orientation and maximum-size termination. Use Supertest with MongoDB for ownership, stale writes and atomicity. Exercise the full create → model → propose → analyze → review → merge → inspect flow with reload and conflict recovery. These are required tests, not recorded passes.
