# Deployment

Promise MCP is a hosted HTTP MCP endpoint backed by the Promise platform API.

## Runtime

Required environment:

- `PORT` — HTTP port, defaults to `3000`.
- `PROMISE_PLATFORM_API_URL` — platform origin, defaults to `https://api.usepromise.ai`.
- `PROMISE_APP_URL` — app origin used for signup/auth handoff, defaults to `https://app.usepromise.ai`.
- `PROMISE_SITE_URL` — public docs origin, defaults to `https://www.usepromise.ai`.

Endpoints:

- `GET /healthz` — health check.
- `POST /mcp` — JSON-RPC MCP endpoint supporting `initialize`, `tools/list`, and `tools/call`.

## Local smoke test

```bash
npm install
npm run build
npm test
npm run smoke
npm run start
```

Then call the hosted MCP endpoint:

```bash
curl -sS http://localhost:3000/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | jq
```

Unauthenticated protected tools return a structured `promise_auth_required`
result with a Promise-controlled `authorizationUrl`.

Authorized tools expect the agent to send the token issued by Promise:

```bash
curl -sS http://localhost:3000/mcp \
  -H 'content-type: application/json' \
  -H 'authorization: Bearer pmcp_...' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_today","arguments":{}}}' | jq
```

## Container

```bash
docker build -t promise-mcp .
docker run --rm -p 3000:3000 \
  -e PROMISE_PLATFORM_API_URL=https://api.usepromise.ai \
  -e PROMISE_APP_URL=https://app.usepromise.ai \
  promise-mcp
```

## Production deployment

Production deploys run from this repository with GitHub Actions:

```bash
gh workflow run "Deploy Azure production" --repo UsePromise/promise-mcp --ref main -f operation=inspect
gh workflow run "Deploy Azure production" --repo UsePromise/promise-mcp --ref main -f operation=deploy
```

The workflow builds and validates the MCP server, pushes a digest-pinned
`promise-mcp` image to the existing Promise Azure Container Registry, then
creates or updates a dedicated Azure Container App named by
`AZURE_MCP_APP_NAME`. It reuses the existing production Container Apps
environment and managed identity from the web Container App, while keeping the
MCP runtime separate from the web/app container.

Required GitHub environment variables for the `production` environment:

- `AZURE_CLIENT_ID`
- `AZURE_TENANT_ID`
- `AZURE_SUBSCRIPTION_ID`
- `AZURE_RESOURCE_GROUP`
- `AZURE_ACR_NAME`
- `AZURE_WEB_APP_NAME`
- `AZURE_MCP_APP_NAME`
- `PRODUCTION_API_URL`
- `PROMISE_APP_URL`
- `PROMISE_SITE_URL`

The deploy operation smoke-tests `GET /healthz` and `POST /mcp tools/list`
against the generated Azure Container Apps endpoint.

Production custom domain:

- `https://mcp.usepromise.ai/healthz`
- `https://mcp.usepromise.ai/mcp`

DNS records:

- `CNAME mcp.usepromise.ai` ->
  `promise-prod-mcp.happyground-31cff10e.northeurope.azurecontainerapps.io`
- `TXT asuid.mcp.usepromise.ai` ->
  `AD80362ED818BCAC7B10C698CB3B3096DFCB34FC9F0D82187E4CA220D8C1E9D4`

Before public directory submission, deploy the matching platform release that
adds `/mcp/authorize` grant issuance and `pmcp_` token verification. The token is
opaque to the MCP server; the platform stores only a SHA-256 hash, expiry,
scopes, and authorization audit metadata.

## Stored-data read tools rollout

Deploy the matching platform API/shared-contract and product-web consent changes
before this MCP release. The API adds `agentMail.categories`, `agentMail.list`,
`agentMail.get`, and `agentMail.thread`; explicitly grants the calendar,
commerce, and relationship read procedures; and enforces source availability on
calendar/commerce evidence. Product web must understand and display all new
scope labels before users authorize them.

No schema migration, new service, queue, cache, or provider permission is needed:
grant scopes remain in the existing JSON arrays. Existing tokens retain their
original scopes. A 403 returns an explicit authorization handoff rather than
attempting a broader backend API. `MAILBOX_READING_ENABLED` still gates mail.
Calendar status/freshness and commerce evidence remain authoritative.

Verify the vendored contract with
`npm run contract:sync -- /path/to/platform --check`, run build/tests/smoke, and use a newly consented test grant to list
categories, page through receipts, open an email/thread, and read the authorized
context tools. Confirm that an old memory-only grant cannot read mail, calendar,
or commerce. Do not treat tool discovery as proof that the platform is deployed
or the mail capability is enabled.

Rollback MCP first to hide the added tools; old API and grant behavior remains
compatible. Rolling the platform back rejects new scopes/procedures rather than
widening old grants. Registry metadata describes this release's source
capabilities; publish it only after the coordinated runtime rollout.

## Premium organization tools rollout

Public discovery stays at 18 tools. `MAIL_ORGANIZATION_ENABLED=true` enables
per-request discovery against `mailOrganization.capability`. Only a mail-read
grant with a positive platform response gets 20 tools. Do not cache the result
across grants. Missing authorization or a failed probe hides both tools. The
workflow exercises both catalogs with fixtures and expects 18 publicly. Deploy platform support for
`mailOrganization.agentStatus`, `mailOrganization.preview`, and the reviewed
web management controls first. Native controls use the synchronized
`mail.organization.v1` contract. These two MCP tools remain read-only and use
the existing explicit mail-read scope; deploying them never enables filing.
The platform reuses its durable mailbox-action queue and outbox, with policy
state under account settings; no migration or separate scheduler is required.

Check the tool surface after the new Container App revision is ready. A healthy
old revision can serve `/healthz` while rollout is still in progress.
