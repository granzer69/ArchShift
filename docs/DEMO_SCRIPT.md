# Demonstration script (3–5 minutes)

Start from the [README](../README.md) locally and sign in using your generated owner token. Keep that token out of screen recordings.

1. Create project **Commerce**. Load example and save the graph. Five components illustrate Storefront, Order service, Order records, Payments and Notifications. Relationships point consumer → dependency. Dashed edges are optional.
2. Open Registry. Add a blocking cycle-prohibition contract, a Checkout journey containing Storefront then Order service, and Checkout smoke mapped to that journey.
3. Return to Baseline. Create **Version checkout API** and confirm freeze/branch. Change Order service's API tag from v1 to v2, then connect Order service to Storefront with SYNC_API. Save and Analyze.
4. Inspect the semantic changes, potential impacts and the cycle finding. Submit for review. Approval is disabled and merge is unavailable. Explain why the server also refuses a blocked approval.
5. Choose the reverse dependency in Inspector and Remove dependency. Save and Analyze again. The cycle disappears while the valid API change remains. Trace an impact path, read Checkout and Checkout smoke recommendations, expand the implementation blueprint.
6. Submit for review, approve and merge. Open Version history, inspect version 1 and version 2. Their API revision tags differ. Refresh and re-open to show persistence.
7. Explain the model's limits. Impact is conditional on declared relationships, and recommended tests still require execution.

Screenshots captured by the real Playwright flow are stored in [images](images). The final test matrix records the actual run result.
