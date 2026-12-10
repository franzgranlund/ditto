import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MCP_DISABLED = "MCP är avstängt. Aktivera MCP under Inställningar → MCP-integration i Ditto.";

export function readMcpEnabled(profile: string): boolean {
  try {
    return JSON.parse(readFileSync(join(profile, "mcp-settings.json"), "utf8"))?.enabled === true;
  } catch {
    return false;
  }
}

export function saveMcpEnabled(profile: string, enabled: boolean): void {
  const file = join(profile, "mcp-settings.json");
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temporary, JSON.stringify({ enabled }), { flag: "wx", mode: 0o600 });
    renameSync(temporary, file);
  } catch (error) {
    try { unlinkSync(temporary); } catch { /* The temporary file may not exist. */ }
    throw error;
  }
}
