import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { DittoService } from "./service";

export function startMcp(service: DittoService, version: string, readOnly: boolean) {
  return serveStdio(() => {
    const server = new McpServer({ name: "ditto", version });
    for (const [name, operation] of Object.entries(service.tools)) {
      if (operation.access !== "read" && (readOnly || operation.access !== "safe-write")) continue;
      server.registerTool(name, {
        description: operation.description,
        inputSchema: operation.input,
        outputSchema: operation.output,
        annotations: { readOnlyHint: operation.access === "read" }
      }, async (args: unknown) => {
        const result = service.invoke(name as keyof typeof service.tools, args, readOnly);
        return { structuredContent: { result }, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
      });
    }
    return server;
  }, { onerror: error => console.error(error.message) });
}
