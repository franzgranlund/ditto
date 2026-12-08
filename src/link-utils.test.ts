import { describe, expect, it } from "vitest";
import { collectNoteLinks, extractLinks } from "../electron/link-utils";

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

describe("collectNoteLinks", () => {
  it("samlar klickbara länkar och inklistrade URL:er från kommentarer", () => {
    expect(collectNoteLinks([], [
      { body_html: '<a href="https://example.com/guide">Guide</a>' },
      { body_html: '<p>Se https://example.com/support.</p>' },
    ])).toEqual([
      { url: "https://example.com/guide", text: "Guide" },
      { url: "https://example.com/support", text: null },
    ]);
  });

  it("prioriterar anteckningens länktext och fyller på med nyaste meningsfulla kommentartext", () => {
    const noteLinks = [
      { url: "https://example.com/a", text: "Från anteckningen" },
      { url: "https://example.com/b", text: null },
    ];
    expect(collectNoteLinks(noteLinks, [
      { body_html: '<a href="https://example.com/a">Annan text</a> https://example.com/b' },
      { body_html: '<a href="https://example.com/b">Nyare text</a>' },
      { body_html: '<a href="https://example.com/b">Äldre text</a>' },
    ])).toEqual([
      noteLinks[0],
      { url: noteLinks[1].url, text: "Nyare text" },
    ]);
    expect(collectNoteLinks(noteLinks, [])).toEqual(noteLinks);
  });
});
