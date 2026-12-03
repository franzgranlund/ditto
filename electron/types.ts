export type ContextType = "teams-call" | "phone-call" | "email" | "teams-chat" | "meeting" | "other";

export interface NoteInput {
  id?: string;
  parentId?: string | null;
  sectionId?: string | null;
  draftStartedAt?: string;
  title: string;
  bodyHtml: string;
  dueAt?: string | null;
  contactPeople?: string[];
  context?: {
    type: ContextType;
    people: string[];
    organization?: string;
    email?: string;
    description?: string;
    occurredAt?: string;
  } | null;
}
