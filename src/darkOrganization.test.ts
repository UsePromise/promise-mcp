import assert from "node:assert/strict";
import { test } from "node:test";

test("default catalog excludes organization and direct calls cannot reach the platform", async () => {
  delete process.env.MAIL_ORGANIZATION_ENABLED;
  const { executePromiseTool, mcpToolDefinitions } = await import("./toolHandlers.js");
  const names = mcpToolDefinitions().map((tool) => tool.name);
  assert.equal(names.length, 18);
  for (const name of ["get_mail_organization", "preview_mail_organization"] as const) {
    assert.ok(!names.includes(name));
    const result = await executePromiseTool(name, {}, {});
    assert.deepEqual(result.structuredContent, { type: "promise_tool_not_found", tool: name });
  }
});
