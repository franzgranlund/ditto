import { describe, expect, it } from "vitest";
import { completionCountdownSeconds, DEFAULT_LIST_META_ORDER, extractImageSources, filterPeopleSuggestions, groupNotesBySection, isOverdue, normalizeContactPeople, normalizeListMetaOrder, UNSECTIONED_ID } from "./lib";
import type { Note } from "./types";

const note = (overrides: Partial<Note> = {}): Note => ({
  id: "1", parentId: null, title: "Test", bodyHtml: "", status: "open", flagged: false, dueAt: null,
  completedAt: null, deletedAt: null, createdAt: "2026-01-01T10:00:00Z", updatedAt: "2026-01-01T10:00:00Z",
  context: null, contactPeople: [], links: [], ...overrides, sectionId: overrides.sectionId ?? null, commentCount: overrides.commentCount ?? 0,
});

describe("isOverdue", () => {
  it("identifierar en passerad deadline", () => expect(isOverdue(note({ dueAt: "2026-01-01T09:00:00Z" }), new Date("2026-01-01T10:00:00Z"))).toBe(true));
  it("ignorerar klara anteckningar", () => expect(isOverdue(note({ dueAt: "2026-01-01T09:00:00Z", status: "completed" }), new Date("2026-01-01T10:00:00Z"))).toBe(false));
});

describe("extractImageSources", () => {
  it("hittar bilder i samma ordning som de visas", () => {
    expect(extractImageSources('<p>Text</p><img src="data:image/png;base64,abc"><img alt="x" src="https://example.com/image.jpg">')).toEqual([
      "data:image/png;base64,abc",
      "https://example.com/image.jpg",
    ]);
  });
  it("ignorerar osäkra bildkällor", () => expect(extractImageSources('<img src="javascript:alert(1)">')).toEqual([]));
});

describe("completionCountdownSeconds", () => {
  const deadline = 10_000;

  it("räknar ned i hela sekunder", () => {
    expect(completionCountdownSeconds(deadline, 5_000)).toBe(5);
    expect(completionCountdownSeconds(deadline, 5_999)).toBe(5);
    expect(completionCountdownSeconds(deadline, 6_000)).toBe(4);
  });

  it("stannar på noll när sluttiden har passerat", () => {
    expect(completionCountdownSeconds(deadline, 10_000)).toBe(0);
    expect(completionCountdownSeconds(deadline, 12_000)).toBe(0);
  });
});

describe("normalizeContactPeople", () => {
  it("delar kommaseparerade namn och tar bort tomma värden", () => {
    expect(normalizeContactPeople(["Anna, Erik", "  ", "Lisa  Nilsson"])).toEqual(["Anna", "Erik", "Lisa Nilsson"]);
  });

  it("tar bort dubbletter utan hänsyn till skiftläge", () => {
    expect(normalizeContactPeople(["Anna", "anna", "ANNA"])).toEqual(["Anna"]);
  });
});

describe("filterPeopleSuggestions", () => {
  const suggestions = ["Anna Andersson", "Erik Eriksson", "Lisa Nilsson", "Nils Svensson", "Sven Nilsson"];

  it("visar alfabetiska förslag och döljer redan valda namn", () => {
    expect(filterPeopleSuggestions(suggestions, ["anna andersson"], "")).toEqual(["Erik Eriksson", "Lisa Nilsson", "Nils Svensson", "Sven Nilsson"]);
  });

  it("matchar delar av namn och prioriterar prefix", () => {
    expect(filterPeopleSuggestions(suggestions, [], "nil")).toEqual(["Nils Svensson", "Lisa Nilsson", "Sven Nilsson"]);
  });

  it("begränsar antalet förslag", () => {
    expect(filterPeopleSuggestions(suggestions, [], "", 2)).toEqual(["Anna Andersson", "Erik Eriksson"]);
  });
});

describe("groupNotesBySection", () => {
  it("följer sektionsordningen, döljer tomma grupper och lägger utan sektion sist", () => {
    const groups = groupNotesBySection([
      note({ id: "unsectioned" }),
      note({ id: "work-note", sectionId: "work" }),
    ], [
      { id: "private", name: "Privat", sortOrder: 0 },
      { id: "work", name: "Arbete", sortOrder: 1 },
    ]);

    expect(groups.map(group => group.id)).toEqual(["work", UNSECTIONED_ID]);
    expect(groups.map(group => group.notes.map(item => item.id))).toEqual([["work-note"], ["unsectioned"]]);
  });
});

describe("normalizeListMetaOrder", () => {
  it("behåller en giltig vald ordning", () => {
    expect(normalizeListMetaOrder(["contacts", "due", "context-time", "context"])).toEqual(["contacts", "due", "context-time", "context"]);
  });

  it("tar bort okända och dubblerade värden samt fyller på saknade fält", () => {
    expect(normalizeListMetaOrder(["contacts", "unknown", "contacts", "due"])).toEqual(["contacts", "due", "context", "context-time"]);
  });

  it("använder standardordningen för ogiltigt lagrade värden", () => {
    expect(normalizeListMetaOrder("invalid")).toEqual(DEFAULT_LIST_META_ORDER);
  });
});
