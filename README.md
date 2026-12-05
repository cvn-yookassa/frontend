# OrderRescue frontend

Run `npm ci` and `npm run dev`. The demo opens as an Alpha manager. Use the account menu to switch stores, roles, themes or simulated failures. Owners can edit the graph, model and warehouse settings.

The mock uses Vite HTTP middleware in development and preview. State is kept in the process and isolated by merchant. Restart for fresh orders. Provider checks, payments and delivery are simulated. The source OpenAPI and example payloads are in src/lib.

For the BFF set VITE_API_MODE=live before building. VITE_BFF_ORIGIN enables development proxying. Route /auth, /idp and /v1 to their services on the deployment origin. Build with npm run build; preview with npm run preview.

Run npm test for browser checks with local Chrome. PLAYWRIGHT_CHANNEL selects another installed Chromium channel.

scripts/sync.ps1 fetches backend and deploy every two minutes into .sync/{backend,deploy}.git. The single-instance watcher runs until stopped. Read each repository’s log under .sync. Use git --git-dir=.sync/backend.git log --remotes to inspect changes. Credentials come from Git. The sibling working trees remain under their owners’ control.

The interface uses UI SDK primitives, Svelte Flow, Inter from Fontsource and Obel Mono (OFL in static/fonts).

### Run updates

GET /v1/runs/{id} accepts application/x-ndjson or application/json. The demo writes one complete Run snapshot per newline and closes the stream at COMPLETE, PARTIAL or FAILED. Each snapshot carries the cumulative events and optional answer_text. Tool events use call_id to correlate start and finish, stage_code for the tool name, server for the MCP server label and status (running, done or failed). The standard JSON response remains supported by polling. For a live BFF, omit MCP metadata when the source is unknown.
