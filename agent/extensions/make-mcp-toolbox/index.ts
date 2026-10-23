import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { truncateHead } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

type McpTool = {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
};

type JsonRpcResponse = {
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

const toolboxUrl = process.env.MAKE_MCP_URL;
const toolboxKey = process.env.MAKE_MCP_KEY;
const protocolVersion = "2025-03-26";
let requestId = 0;

function toolName(name: string, used: Set<string>): string {
  const base = `make_${name.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "tool"}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) candidate = `${base}_${suffix++}`;
  used.add(candidate);
  return candidate;
}

function text(value: unknown): string {
  const output = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return truncateHead(output ?? "", { maxLines: 2000, maxBytes: 50_000 }).content;
}

async function rpc(method: string, params?: unknown, signal?: AbortSignal): Promise<unknown> {
  if (!toolboxUrl || !toolboxKey) throw new Error("MAKE_MCP_URL and MAKE_MCP_KEY must be set before starting Pi.");
  const response = await fetch(toolboxUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${toolboxKey}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": protocolVersion,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, ...(params === undefined ? {} : { params }) }),
    signal,
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Make MCP request failed (${response.status}): ${body}`);

  // Make's stateless endpoint normally returns JSON. Support SSE responses too.
  const sseMessages = body
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  const jsonText = sseMessages.length > 0 ? sseMessages.at(-1)! : body;
  const payload = JSON.parse(jsonText) as JsonRpcResponse;
  if (payload.error) throw new Error(`MCP error ${payload.error.code}: ${payload.error.message}`);
  return payload.result;
}

async function notify(method: string, params?: unknown): Promise<void> {
  if (!toolboxUrl || !toolboxKey) return;
  const response = await fetch(toolboxUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${toolboxKey}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": protocolVersion,
    },
    body: JSON.stringify({ jsonrpc: "2.0", method, ...(params === undefined ? {} : { params }) }),
  });
  if (!response.ok) throw new Error(`Make MCP notification failed (${response.status}).`);
}

export default async function makeMcpToolbox(pi: ExtensionAPI) {
  let loaded = false;
  let loadError: string | undefined;
  let discoveredTools: McpTool[] = [];

  pi.registerTool({
    name: "make_mcp_status",
    label: "Make MCP status",
    description: "Check whether the Make MCP Toolbox connection and scenario tools loaded successfully.",
    parameters: Type.Object({}),
    async execute() {
      const configured = Boolean(toolboxUrl && toolboxKey);
      const status = !configured
        ? "Make MCP is not configured. Set MAKE_MCP_URL and MAKE_MCP_KEY before starting Pi."
        : loaded
          ? "Make MCP Toolbox is connected and its scenario tools are loaded."
          : `Make MCP Toolbox did not load: ${loadError ?? "unknown error"}`;
      return { content: [{ type: "text", text: status }], details: { configured, loaded, error: loadError } };
    },
  });

  pi.registerTool({
    name: "make_mcp_list_tools",
    label: "List Make MCP tools",
    description: "List Make Toolbox scenarios available to Pi as MCP tools.",
    parameters: Type.Object({}),
    async execute() {
      const message = loaded
        ? discoveredTools.length > 0
          ? discoveredTools.map((tool) => `${tool.name}\n${JSON.stringify(tool.inputSchema ?? {}, null, 2)}`).join("\n\n")
          : "The Make Toolbox is connected but exposes no active scenarios."
        : `Make MCP Toolbox is unavailable: ${loadError ?? "not loaded"}`;
      return { content: [{ type: "text", text: message }], details: { tools: discoveredTools } };
    },
  });

  pi.registerCommand("make-mcp-status", {
    description: "Show Make MCP Toolbox connection status.",
    handler: async (_args, ctx) => {
      if (!toolboxUrl || !toolboxKey) {
        ctx.ui.notify("Set MAKE_MCP_URL and MAKE_MCP_KEY, then restart Pi.", "warning");
        return;
      }
      ctx.ui.notify(loaded ? "Make MCP Toolbox tools are loaded." : `Make MCP Toolbox unavailable: ${loadError ?? "not loaded"}`, loaded ? "info" : "error");
    },
  });

  if (!toolboxUrl || !toolboxKey) return;

  try {
    await rpc("initialize", {
      protocolVersion,
      capabilities: {},
      clientInfo: { name: "pi-make-toolbox", version: "1.0.0" },
    });
    await notify("notifications/initialized");
    const result = await rpc("tools/list") as { tools?: McpTool[] };
    discoveredTools = result.tools ?? [];
    const used = new Set<string>();
    for (const remoteTool of result.tools ?? []) {
      const name = toolName(remoteTool.name, used);
      pi.registerTool({
        name,
        label: `Make: ${remoteTool.name}`,
        description: remoteTool.description ?? `Run Make MCP tool ${remoteTool.name}.`,
        parameters: Type.Unsafe(remoteTool.inputSchema ?? { type: "object", properties: {} }),
        async execute(_toolCallId, params, signal) {
          const result = await rpc("tools/call", { name: remoteTool.name, arguments: params }, signal);
          return { content: [{ type: "text", text: text(result) }], details: { remoteTool: remoteTool.name, result } };
        },
      });
    }
    loaded = true;
  } catch (error) {
    loadError = error instanceof Error ? error.message : String(error);
  }
}
