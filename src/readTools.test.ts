import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { once } from "node:events";
import superjson from "superjson";
import { MCP_READ_TOOL_NAMES, mcpReadInputs, mcpReadTools } from "./platform/mcp-contract.js";
import { signupUrl } from "./config.js";
process.env.MAIL_ORGANIZATION_ENABLED = "true";
const { executePromiseTool, mcpToolDefinitions } = await import("./toolHandlers.js");
const { handleMcpJsonRpc } = await import("./mcpProtocol.js");
const { startServer } = await import("./server.js");

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
const id = "11111111-1111-4111-8111-111111111111";
const args = {
  list_email_categories: {},
  list_emails: { category: "receipts", evidenceFilter: "payments", query: " invoice ", limit: 2, from: "store@example.test", includeEvidence: true },
  get_email: { id },
  get_email_thread: { threadId: id },
  get_calendar_today: { limit: 3, offset: 3 },
  get_commerce_items: { limit: 4, offset: 8 },
  get_relationship_context: { contactId: id },
  get_mail_organization: {},
  preview_mail_organization: { connectionId: id, limit: 5 },
};

test("evidence filters can overlap without widening subject-only categories", () => {
  for (const evidenceFilter of ["invoices", "giveaways"]) {
    assert.equal(mcpReadInputs.list_emails.parse({ evidenceFilter }).category, "all");
    assert.ok(mcpReadInputs.list_emails.safeParse({ category: "notifications", evidenceFilter }).success);
    assert.ok(!mcpReadInputs.list_emails.safeParse({ category: "people", evidenceFilter }).success);
  }
  for (const category of ["newsletters", "promotions"]) {
    assert.ok(mcpReadInputs.list_emails.safeParse({ category, evidenceFilter: "discounts" }).success);
  }
  assert.ok(!mcpReadInputs.list_emails.safeParse({ category: "newsletters", subjectFilter: "discounts" }).success);
  assert.ok(!mcpReadInputs.list_emails.safeParse({ category: "receipts", evidenceFilter: "discounts" }).success);
});

test("list_emails forwards combined search and counts under the existing mail scope", async () => {
  const search = {
    evidenceFilters: ["payments", "invoices"], evidenceMode: "or", excludeEvidenceFilters: ["orders"],
    merchant: "STORE.test", status: "overdue", excludeSettled: true, minConfidence: "medium",
  };
  assert.deepEqual(mcpReadTools.list_emails.scopes, ["promise.mail.read"]);
  for (const options of [{ countsOnly: true }, { explain: true, sortBy: "dueDate" }]) {
    const result = options.countsOnly ? { count: 7, items: [], nextCursor: null }
      : { items: [{ id, matchedEvidence: ["invoices"], latestReported: { bill: "overdue" } }], nextCursor: "more" };
    globalThis.fetch = async target => {
      const url = new URL(String(target));
      assert.equal(url.pathname, "/api/trpc/agentMail.list");
      assert.deepEqual(superjson.deserialize(JSON.parse(url.searchParams.get("input")!)), {
        category: "all", limit: 20, ...search, merchant: "store.test", ...options,
      });
      return Response.json({ result: { data: superjson.serialize(result) } });
    };
    const response = await executePromiseTool("list_emails", { ...search, ...options }, { accessToken: "pmcp_test" });
    assert.deepEqual(response.structuredContent, result);
  }
});

test("organization discovery and direct calls are fenced per grant and fail closed", async () => {
  const list = async (accessToken?: string) => {
    const reply = await handleMcpJsonRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, accessToken ? { accessToken } : {});
    assert.ok(reply && "result" in reply);
    return (reply.result as { tools: { name: string }[] }).tools.map(({ name }) => name);
  };
  let probes = 0;
  globalThis.fetch = async (url, options) => {
    probes++;
    assert.equal(new URL(String(url)).pathname, "/api/trpc/mailOrganization.capability");
    const token = new Headers(options?.headers).get("authorization");
    if (token === "Bearer unavailable") return new Response(null, { status: 503 });
    return Response.json({ result: { data: superjson.serialize({ available: token === "Bearer pilot" }) } });
  };
  const ordinary = await list();
  assert.equal(ordinary.length, 18);
  assert.equal(probes, 0);
  const pilot = await list("pilot");
  assert.equal(pilot.length, 20);
  assert.deepEqual(pilot.filter((name) => !ordinary.includes(name)), ["get_mail_organization", "preview_mail_organization"]);
  assert.deepEqual(await list("other"), ordinary);
  assert.deepEqual(await list("unavailable"), ordinary);
  const reply = await handleMcpJsonRpc({ jsonrpc: "2.0", id: 2, method: "tools/call",
    params: { name: "get_mail_organization" } }, { accessToken: "other" });
  assert.ok(reply && "result" in reply);
  assert.equal((reply.result as { structuredContent: { type: string } }).structuredContent.type, "promise_tool_not_found");
  assert.equal(probes, 4);
});

test("new tools request only their explicit scopes and never query without authorization", async () => {
  globalThis.fetch = async () => { throw new Error("Must not fetch"); };
  for (const name of MCP_READ_TOOL_NAMES) {
    const result = await executePromiseTool(name, args[name], { clientName: "Agent" });
    const content = result.structuredContent as { requiredScopes: string[]; authorizationUrl: string };
    assert.deepEqual(content.requiredScopes, mcpReadTools[name].scopes);
    const url = new URL(content.authorizationUrl);
    assert.equal(url.searchParams.get("mcpScopes"), mcpReadTools[name].scopes.join(" "));
    assert.equal(url.searchParams.get("mcpClient"), "Agent");
  }
  const defaultScopes = new URL(signupUrl({})).searchParams.get("mcpScopes")!;
  assert.ok(!defaultScopes.includes("promise.mail.read"));
  assert.ok(!defaultScopes.includes("promise.calendar.read"));
  assert.ok(!defaultScopes.includes("promise.commerce.read"));
});

test("each read tool uses the platform contract, GET serialization, bearer auth and preserves evidence/pagination", async () => {
  for (const name of MCP_READ_TOOL_NAMES) {
    const output = {
      items: [{ id, sourceQuote: "untrusted source text", confidence: 0.6 }],
      nextCursor: "opaque", hasMore: true, status: "stale", at: new Date("2026-12-01T00:00:00Z"),
    };
    let calls = 0;
    globalThis.fetch = async (target, options) => {
      calls++;
      const url = new URL(String(target));
      assert.equal(url.pathname, `/api/trpc/${mcpReadTools[name].procedure}`);
      assert.equal(options?.method, "GET");
      assert.equal(options.body, undefined);
      assert.equal(new Headers(options.headers).get("authorization"), "Bearer pmcp_test");
      assert.equal(new Headers(options.headers).get("x-request-id"), "request-123");
      assert.deepEqual(superjson.deserialize(JSON.parse(url.searchParams.get("input")!)), mcpReadInputs[name].parse(args[name]));
      return Response.json({ result: { data: superjson.serialize(output) } });
    };
    const result = await executePromiseTool(name, args[name], { accessToken: "pmcp_test", requestId: "request-123" });
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.structuredContent, output);
    assert.equal(calls, 1);
  }
});

test("invalid category, UUID, pagination, dates, extra fields and ranges never reach the platform", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("Must not fetch"); };
  for (const [name, input] of [
    ["list_emails", { category: "made-up" }],
    ["list_emails", { category: "receipts", subjectFilter: "jobs" }],
    ["list_emails", { category: "receipts", evidenceFilter: "jobs" }],
    ["list_emails", { category: "receipts", evidenceFilter: "payments", subjectFilter: "orders" }],
    ["list_emails", { evidenceFilters: [] }],
    ["list_emails", { evidenceFilters: ["payments", "invoices", "orders", "deliveries", "jobs", "accounts", "school", "family", "support"] }],
    ["list_emails", { evidenceFilter: "payments", evidenceFilters: ["orders"] }],
    ["list_emails", { evidenceFilters: ["payments"], excludeEvidenceFilters: ["payments"] }],
    ["list_emails", { category: "people", excludeEvidenceFilters: ["invoices"] }],
    ["list_emails", { evidenceMode: "or" }],
    ["list_emails", { evidenceFilters: ["link:bill:hidden"] }],
    ["list_emails", { status: "settled" }],
    ["list_emails", { merchant: "https://shop.test" }],
    ["list_emails", { merchant: "shop.test", organization: "store.test" }],
    ["list_emails", { countsOnly: true, explain: true }],
    ["list_emails", { countsOnly: true, cursor: "more" }],
    ["list_emails", { category: "promotions", subjectFilter: "unknown" }],
    ["list_emails", { limit: 51 }],
    ["list_emails", { includeEvidence: "true" }],
    ["list_emails", { after: "tomorrow" }],
    ["list_emails", { after: "2026-12-02T00:00:00Z", before: "2026-12-01T00:00:00Z" }],
    ["list_emails", { query: " " }],
    ["list_emails", { providerToken: "never" }],
    ["get_email", { id: "provider-id" }],
    ["get_email_thread", { threadId: id, cursor: "" }],
    ["get_calendar_today", { offset: 5001 }],
    ["get_commerce_items", { limit: 0 }],
    ["get_relationship_context", {}],
    ["get_mail_organization", { confirmed: true }],
    ["preview_mail_organization", { connectionId: id, limit: 21 }],
    ["preview_mail_organization", { connectionId: id, action: "enable" }],
  ] as const) {
    const result = await executePromiseTool(name, input, { accessToken: "pmcp_test" });
    assert.equal(result.isError, true);
    assert.equal((result.structuredContent as { type: string }).type, "promise_invalid_arguments");
  }
  assert.equal(calls, 0);
});

test("expired or insufficient authorization produces a scoped reconnection handoff", async () => {
  for (const status of [401, 403]) {
    globalThis.fetch = async () => new Response("do not expose backend details", { status });
    const result = await executePromiseTool("list_emails", {}, {
      accessToken: "pmcp_old", clientName: "Agent", returnUrl: "https://agent.example/callback", state: "opaque",
    });
    assert.equal(result.isError, true);
    const content = result.structuredContent as { type: string; requiredScopes: string[]; authorizationUrl: string };
    assert.equal(content.type, "promise_auth_required");
    assert.deepEqual(content.requiredScopes, ["promise.mail.read"]);
    assert.equal(new URL(content.authorizationUrl).searchParams.get("mcpState"), "opaque");
    assert.ok(!JSON.stringify(result).includes("pmcp_old"));
  }
});

test("capability, rate limit, missing source and network failures are usable MCP tool errors", async () => {
  for (const status of [404, 412, 429, 503]) {
    globalThis.fetch = async () => new Response("private backend exception", { status });
    const response = await handleMcpJsonRpc({
      jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_email", arguments: { id } },
    }, { accessToken: "pmcp_test" });
    assert.ok(response && "result" in response);
    const result = response.result as { isError: boolean; structuredContent: { status: number; retryable: boolean } };
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.status, status);
    assert.equal(result.structuredContent.retryable, status >= 500 || status === 429);
    assert.ok(!JSON.stringify(result).includes("private backend exception"));
  }
  globalThis.fetch = async () => { throw new Error("private provider details"); };
  const result = await executePromiseTool("get_email", { id }, { accessToken: "pmcp_test" });
  assert.equal(result.isError, true);
  assert.ok(!JSON.stringify(result).includes("private provider details"));
});

test("capture writes remain POST mutations after query transport is corrected", async () => {
  for (const name of ["capture_note", "create_follow_up"] as const) {
    globalThis.fetch = async (target, options) => {
      assert.equal(new URL(String(target)).pathname, "/api/trpc/capture.create");
      assert.equal(options?.method, "POST");
      const input = superjson.deserialize<{ title: string }>(JSON.parse(String(options.body)));
      assert.equal(input.title, "Remember this");
      return Response.json({ result: { data: superjson.serialize({ saved: true }) } });
    };
    const result = await executePromiseTool(name, { title: "Remember this", transcript: "Remember this" }, { accessToken: "pmcp_test" });
    assert.deepEqual(result.structuredContent, { saved: true });
  }
});

test("unknown write outcomes do not encourage unsafe retries", async () => {
  globalThis.fetch = async () => { throw new Error("network timeout after write"); };
  const result = await executePromiseTool("capture_note", { transcript: "Remember this" }, { accessToken: "pmcp_test" });
  assert.equal(result.isError, true);
  assert.equal((result.structuredContent as { retryable: boolean }).retryable, false);
});

test("tool discovery advertises bounded inputs and read-only safety", () => {
  const definitions = mcpToolDefinitions();
  for (const name of MCP_READ_TOOL_NAMES) {
    const tool = definitions.find((definition) => definition.name === name)!;
    assert.deepEqual(tool.inputSchema, mcpReadTools[name].inputSchema);
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.ok(tool.description.includes("untrusted data"));
  }
});

test("HTTP MCP endpoint is responsive and carries agent authorization through to platform queries", async () => {
  const server = startServer(0);
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const origin = `http://127.0.0.1:${address.port}`;
    const health = await originalFetch(`${origin}/healthz`);
    assert.equal((await health.json() as { status: string }).status, "ok");
    let calls = 0;
    globalThis.fetch = async (target, options) => {
      calls++;
      assert.equal(new URL(String(target)).pathname, "/api/trpc/agentMail.list");
      assert.equal(options?.method, "GET");
      assert.equal(new Headers(options.headers).get("authorization"), "Bearer pmcp_http_test");
      return Response.json({ result: { data: superjson.serialize({ items: [], nextCursor: null }) } });
    };
    const response = await originalFetch(`${origin}/mcp`, {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer pmcp_http_test" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 8, method: "tools/call", params: {
        name: "list_emails", arguments: { category: "receipts" },
      } }),
    });
    assert.equal(response.status, 200);
    const result = await response.json() as { id: number; result: { structuredContent: unknown } };
    assert.equal(result.id, 8);
    assert.deepEqual(result.result.structuredContent, { items: [], nextCursor: null });
    assert.equal(calls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
