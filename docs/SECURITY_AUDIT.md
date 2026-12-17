# Final security audit | 17 December 2026

Scope: local single-owner deployment. Inspected implementation rather than relying on prior PASS. A new high-tier independent reviewer was dispatched but was unable to execute due to account usage limit; this report reflects direct orchestrator inspection, the earlier independent [security review](reviews/security.md), and current executable evidence. The follow-up independent gpt-6.3-astra xhigh critical audit passed 13 additional Host/Origin and invalid-port Supertest checks, and confirmed production remains bound to 3000 while E2E uses 3017. No penetration testing of external hosts.

| Area | Evidence inspected | Conclusion |
|---|---|---|
| Authentication | server/src/app.ts requires one Bearer header of 64 lowercase hex characters, constant-time comparison; only exact GET health exempt | Local token gate. No multi-user sessions, password reset or rotation interface |
| Ownership | projects-store.ts fixed local owner and owner-scoped queries; projects.ts nested proposal IDs | Foreign owner/parent checks exercised in projects.test.ts; grant is all-local-owner |
| Browser boundary | exact Host, optional exact Origin, loopback bind in main/local, no CORS, CSP and no-store | Local attack surface. A trusted machine and private MongoDB are prerequisites |
| Validation and injection | Zod strict schemas, canonical UUIDs, JSON content type/UTF-8 and 256 KiB limit, reject extra fields, graph identity checks; selectors constructed server-side | No direct client query operators; schema and API negative tests |
| Model resource bounds | max 64 nodes/128 edges, 64 KiB BSON graph, bounded registries and 8 MiB project; cycle-safe BFS and SCCs | Graph and serialized aggregate rejected over bounds |
| Data integrity | If-Match revision, conditional replace, current version and rule/engine bindings; immutable snapshot; server recomputation | Real MongoDB race and lost acknowledgement tests; single-document atomicity |
| Secrets and errors | main.ts fixed startup diagnostic, app.ts controlled API errors, no token in client storage, no raw HTML | Earlier credential disclosure P1 fixed; current tracked-tree pattern scan found no matches for private keys, GitHub/OpenRouter tokens or authenticated MongoDB URIs. Local owner-token file ignored |
| Dependencies | package-lock.json and THIRD_PARTY_NOTICES.md; Mongoose 9.13.6 | Prior critical advisories fixed; fresh npm audit result recorded in final audit |

## Risks and boundaries

No public service authorisation. Remote TLS, multi-user authorization, brute-force protection, recovery, backups, database authentication and operational monitoring require a separate deployment model. A local attacker with an owner token can perform all project mutations. Graph evidence is derived from declarations and is not an operational security scanner. The regex secret scan is a bounded check and does not prove absence of every possible credential.

No P0/P1 defect identified by this direct source inspection. Final release remains conditional on fresh tests, complete review gate and human approval.

## Final dependency and secret check

On 17 December, npm audit --omit=dev --audit-level=high --json reported zero info, low, moderate, high or critical runtime advisories. A targeted git grep credential-pattern scan reported no tracked matches. git ls-files found no .env, node_modules, .cache, .local or test-results entries. The generated local owner token remains ignored. Review the public artifact again immediately before publication.
