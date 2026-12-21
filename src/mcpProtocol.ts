import { z } from "zod";
import { ToolName } from "./toolCatalog.js";
import { executePromiseTool, mcpToolDefinitions, type ToolExecutionContext } from "./toolHandlers.js";
import { MCP_ORGANIZATION_CAPABILITY } from "./platform/mcp-contract.js";
import { PromisePlatformClient } from "./platformClient.js";

function organizationTool(name: string) {
  return name === "get_mail_organization" || name === "preview_mail_organization";
}

async function organizationAvailable(context: ToolExecutionContext) {
  if (process.env.MAIL_ORGANIZATION_ENABLED !== "true" || !context.accessToken) return false;
  try {
    const client = new PromisePlatformClient({
      accessToken: context.accessToken, ...(context.requestId ? { requestId: context.requestId } : {}),
    });
    const result = await client.call<{ available: boolean }>(MCP_ORGANIZATION_CAPABILITY, {});
    return result.available === true;
  } catch {
    return false;
  }
}

const requestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.unknown().optional(),
}).strict();

type JsonRpcId = string | number | null;

export async function handleMcpJsonRpc(input: unknown, context: ToolExecutionContext) {
  const request = requestSchema.parse(input);
  const id = request.id ?? null;

  switch (request.method) {
    case "initialize":
      return result(id, {
        protocolVersion: "2025-03-26",
        serverInfo: { name: "Promise MCP", version: "0.1.0" },
        capabilities: { tools: { listChanged: false } },
      });
    case "tools/list": {
      const available = await organizationAvailable(context);
      return result(id, { tools: mcpToolDefinitions().filter(({ name }) => available || !organizationTool(name)) });
    }
    case "tools/call": {
      const params = z.object({
        name: ToolName,
        arguments: z.unknown().optional(),
      }).strict().parse(request.params);
      if (organizationTool(params.name) && !await organizationAvailable(context)) {
        return result(id, {
          isError: true, structuredContent: { type: "promise_tool_not_found", tool: params.name },
          content: [{ type: "text", text: "Tool not found." }],
        });
      }
      const toolResult = await executePromiseTool(params.name, params.arguments ?? {}, context);
      return result(id, toolResult);
    }
    case "notifications/initialized":
      return null;
    default:
      return error(id, -32601, `Unsupported MCP method: ${request.method}`);
  }
}

export function result(id: JsonRpcId, value: unknown) {
  return { jsonrpc: "2.0", id, result: value };
}

export function error(id: JsonRpcId, code: number, message: string, data?: unknown) {
  return { jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } };
}
