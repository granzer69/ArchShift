# Code0 development evidence

The assessment requires 3–5 genuine activities in the [Frigga Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0).

Code0 v2.3.4 was installed in VS Code and the owner authenticated to Frigga. An initial schema prompt through the default Codex provider failed to start because the Windows restricted-token sandbox could not enforce deny-read restrictions. Two further attempts through OpenRouter Auto (free) were interrupted before substantive responses. These attempts are excluded from the activity count.

On 17 December 2026 the owner configured OpenRouter free models and approved its data processing notice. The following are three completed development activities in the CodeZero Chat tab for the ArchShift workspace. The provider switched models when the chosen model was busy, as reported in the extension UI. Each response is transcribed from the displayed final answer.

## 1. Schema validation and Unicode boundary tests

**Actual prompt**

> Schema QA: Zod rejects Cc and Cs Unicode categories before trim and counts 80 code points. Suggest two concrete negative and positive tests and explain one remaining edge case briefly. Text answer only.

**Actual response — NVIDIA Nemotron 3.5 Super VL (free fallback from Google Gemma 4 26B A4B)**

> Negatives: `"a\u0001"` (a Cc control char) and an 81-character ASCII string. Positives: `"Hello"` and exactly 80 valid non-Cc/Cs characters. Remaining edge case: rejection happens before trim, so `"label \t"` is rejected for a trailing tab even though trimming would keep it valid; also, astral characters count as two UTF-16 code units, so 41 emoji exceed an 80-unit cap despite being 41 code points.

**Independent verification and decision**

Adopt the explicit ASCII and control-character cases. The intentional boundary control rejection is retained. Reject the implication of an 80-unit cap for ArchShift, since the implementation counts Unicode code points with Array.from. The new regression confirms 41 valid astral emoji are accepted. All five shared schema tests passed using `node node_modules/vitest/vitest.mjs run packages/shared`.

## 2. Required-path precedence and deterministic ordering

**Actual prompt**

> Engine verification: A depends on B optionally, A depends on C required, C depends on B required, all SYNC_API. B changes API. Required paths outrank optional paths, then distance and lexicographic ordering. Which witness should A get? Suggest one equal-length tie test. Answer in 45 words, no tools.

**Actual response — NVIDIA Nemotron 3.5 Lightning (free fallback from Nemotron 3.5 Super VL)**

> A gets the required path via C, because required outranks optional.
> Equal-length tie test: A depends on optional X and required Y, both at depth 1; tiebreaker is lexicographic order (X before Y).

**Independent verification and decision**

Accept the required witness via C. Reject the tie-break example because the required path class takes precedence before lexical ordering. Add a fixture with an optional direct shortcut and two equal-length required paths, comparing edge IDs and the chosen indirect path on both snapshots. All 29 engine tests passed with `node node_modules/vitest/vitest.mjs run packages/engine`.

## 3. Delayed proposal response and navigation regression

**Actual prompt**

> Browser regression QA: navigating to proposal A clears view while its report request is delayed. Two siblings A/B may have equal ETags and analysis bindings. The Proposals tab previously checked view.proposal while loading; now checks destination.proposalId. What three assertions should a Playwright regression make? Short concrete answer only.

**Actual response — NVIDIA Nemotron 3 Ultra (free fallback from Nemotron 3.5 Lightning)**

> 1. After clicking proposal A, the view stays on A (not cleared to B or empty) while the report request is in-flight.
> 2. If A and B share identical ETags/bindings, rapid A→B→A navigation leaves the view on A when the last request resolves.
> 3. The Proposals tab reads `destination.proposalId` (not `view.proposal`) to decide which proposal is active during loading.

**Independent verification and decision**

Reject the first assertion as written. The application deliberately clears the old view and shows loading while collecting coherent data. Adopt the navigation check and return-to-A coverage. The parent independently diagnosed the earlier hung regression: implicit select labels and the active Proposals tab's stale view-based condition. The corrected test delays A's response, navigates to B, verifies B-specific evidence despite equal bindings, releases A and checks B again, then returns to A and checks A-specific evidence. See `e2e/keyboard-sibling.spec.ts`.

The original two browser tests passed after the navigation fix. The stronger return-to-A assertion passed in the final verification run and clean checkout.

The activities used genuine extension responses and independently authored tests. No provider-generated files were copied into the application. Implementation and evidence commit: 8c90547 (local development history). The final verification passed strict TypeScript, Vite production build, 45 Vitest tests and both Chrome workflows in the primary workspace and the clean checkout.
## Final audit cross-check

The original assignment was reread on 17 December 2026. It explicitly requires 3–5 activities, what was independently verified and the outcome. The three observed CodeZero responses above meet that documentation requirement, including the actual provider fallbacks, accepted and rejected suggestions, and independently executed checks. Failed provider attempts are excluded. The owner must understand and explain the implementation personally. No fresh Code0 session was fabricated for the audit.
