import type { NoteLink } from "./api-types";

const urlPattern = /https?:\/\/[^\s<>'\"]+/gi;

export function decodeHtmlEntities(value: string) {
  const named: Record<string, string> = { amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: '"' };
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&([a-z]+);/gi, (match, entity) => named[entity.toLowerCase()] ?? match);
}

export function plainText(html: string) {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

export function extractLinks(title: string, html: string) {
  const links = new Map<string, { url: string; text: string | null }>();
  const add = (rawUrl: string, rawText?: string) => {
    const url = decodeHtmlEntities(rawUrl).replace(/[),.;!?]+$/, "");
    const text = rawText ? plainText(rawText) : "";
    const meaningfulText = text && text !== url ? text : null;
    const existing = links.get(url);
    if (!existing) links.set(url, { url, text: meaningfulText });
    else if (!existing.text && meaningfulText) existing.text = meaningfulText;
  };
  for (const match of html.matchAll(/<a\b[^>]*\bhref=["']((?:https?:\/\/|mailto:|tel:)[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    add(match[1], match[2]);
  }
  const textUrls = `${title} ${plainText(html)}`.match(urlPattern) ?? [];
  textUrls.forEach(url => add(url));
  return [...links.values()];
}

export function collectNoteLinks(noteLinks: readonly NoteLink[], comments: readonly { body_html: string }[]) {
  const links = new Map<string, NoteLink>();
  const add = ({ url, text }: NoteLink) => {
    const current = links.get(url);
    const label = text?.trim();
    if (!current || (!current.text && label && label !== url)) {
      links.set(url, { url, text: label && label !== url ? label : null });
    }
  };
  noteLinks.forEach(add);
  for (const comment of comments) extractLinks("", comment.body_html).forEach(add);
  return [...links.values()];
}
