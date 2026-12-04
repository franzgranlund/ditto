import type { ContextType, ListMetaField, Note, Section } from "./types";

export const UNSECTIONED_ID = "__unsectioned";
export const DEFAULT_LIST_META_ORDER: ListMetaField[] = ["due", "context", "context-time", "contacts"];

export function normalizeListMetaOrder(value: unknown): ListMetaField[] {
  const valid = new Set<ListMetaField>(DEFAULT_LIST_META_ORDER);
  const normalized: ListMetaField[] = [];
  if (Array.isArray(value)) {
    value.forEach(field => {
      if (typeof field === "string" && valid.has(field as ListMetaField) && !normalized.includes(field as ListMetaField)) {
        normalized.push(field as ListMetaField);
      }
    });
  }
  DEFAULT_LIST_META_ORDER.forEach(field => {
    if (!normalized.includes(field)) normalized.push(field);
  });
  return normalized;
}

export const contextLabels: Record<ContextType, string> = {
  "teams-call": "Teams-samtal",
  "phone-call": "Telefonsamtal",
  email: "E-post",
  "teams-chat": "Teams-chatt",
  meeting: "Möte",
  other: "Annat",
};

export function sanitizeHtml(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  document.querySelectorAll("script,style,iframe,object,embed,form").forEach((node) => node.remove());
  document.querySelectorAll("*").forEach((node) => {
    for (const attribute of Array.from(node.attributes)) {
      if (attribute.name.startsWith("on") || attribute.name === "style") node.removeAttribute(attribute.name);
      if ((attribute.name === "href" || attribute.name === "src") && /^(javascript|file):/i.test(attribute.value)) {
        node.removeAttribute(attribute.name);
      }
    }
  });
  return document.body.innerHTML;
}

export function isOverdue(note: Note, now = new Date()) {
  return note.status === "open" && Boolean(note.dueAt) && new Date(note.dueAt!).getTime() < now.getTime();
}

export function completionCountdownSeconds(deadline: number, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function normalizeContactPeople(values: string[]) {
  const people = new Map<string, string>();
  for (const value of values.flatMap(item => item.split(","))) {
    const name = value.trim().replace(/\s+/g, " ");
    if (name && !people.has(name.toLocaleLowerCase("sv-SE"))) people.set(name.toLocaleLowerCase("sv-SE"), name);
  }
  return [...people.values()];
}

export function filterPeopleSuggestions(suggestions: string[], selected: string[], query: string, limit = 8) {
  const selectedKeys = new Set(selected.map(person => person.toLocaleLowerCase("sv-SE")));
  const term = query.trim().toLocaleLowerCase("sv-SE");
  return suggestions
    .filter(person => !selectedKeys.has(person.toLocaleLowerCase("sv-SE")))
    .filter(person => !term || person.toLocaleLowerCase("sv-SE").includes(term))
    .sort((left, right) => {
      if (term) {
        const leftStarts = left.toLocaleLowerCase("sv-SE").startsWith(term);
        const rightStarts = right.toLocaleLowerCase("sv-SE").startsWith(term);
        if (leftStarts !== rightStarts) return leftStarts ? -1 : 1;
      }
      return left.localeCompare(right, "sv-SE", { sensitivity: "accent" });
    })
    .slice(0, limit);
}

export function formatDate(value: string, withTime = false) {
  return new Intl.DateTimeFormat("sv-SE", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" as const } : {}),
  }).format(new Date(value));
}

export function toDateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function extractImageSources(html: string) {
  const sources = Array.from(html.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi), match => match[1]);
  return sources.filter(source => /^(data:image\/|https?:\/\/|blob:)/i.test(source));
}

export function groupNotesBySection(notes: Note[], sections: Section[]) {
  const bySection = new Map<string, Note[]>();
  notes.forEach(note => {
    const key = note.sectionId ?? UNSECTIONED_ID;
    bySection.set(key, [...(bySection.get(key) ?? []), note]);
  });
  const groups = sections.flatMap(section => {
    const groupedNotes = bySection.get(section.id) ?? [];
    return groupedNotes.length ? [{ id: section.id, name: section.name, notes: groupedNotes }] : [];
  });
  const unsectioned = bySection.get(UNSECTIONED_ID) ?? [];
  if (unsectioned.length) groups.push({ id: UNSECTIONED_ID, name: "Utan sektion", notes: unsectioned });
  return groups;
}
