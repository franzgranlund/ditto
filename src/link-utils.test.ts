import { describe, expect, it } from "vitest";
import { extractLinks } from "../electron/link-utils";

describe("extractLinks", () => {
  it("bevarar den första meningsfulla länktexten per unik URL", () => {
    expect(extractLinks("Test", `
      <a href="https://example.com/docs">Dokumentation &amp; hjälp</a>
      <a href="https://example.com/docs">En annan text</a>
      <p>Se även https://example.com/support.</p>
    `)).toEqual([
      { url: "https://example.com/docs", text: "Dokumentation & hjälp" },
      { url: "https://example.com/support", text: null },
    ]);
  });

  it("lagrar URL som synlig text utan separat länktext", () => {
    expect(extractLinks("Test", '<a href="https://example.com">https://example.com</a>')).toEqual([
      { url: "https://example.com", text: null },
    ]);
  });
});
