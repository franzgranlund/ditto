import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { DittoService } from "../electron/service";
import type { DittoDatabase } from "../electron/database";
import { coverage } from "../electron/coverage";

describe("MCP-kontrakt", () => {
  const service = new DittoService({} as DittoDatabase);
  it("behåller publicerade verktygsnamn, scheman och behörigheter", () => {
    const contracts = Object.fromEntries(Object.entries(service.tools).map(([name, op]) => {
      const schemas = [z.toJSONSchema(op.input,{io:"input"}), z.toJSONSchema(op.output)];
      const fingerprint = createHash("sha256").update(JSON.stringify(schemas)).digest("hex");
      return [name, [op.access, fingerprint]];
    }));
    expect(contracts).toMatchSnapshot();
  });
  it("har en handler för varje verktyg som appen refererar till", () => {
    for (const name of Object.values(coverage).flat()) {
      if (name !== "ui-only" && name !== "destructive") expect(service.tools).toHaveProperty(name);
    }
  });
});
