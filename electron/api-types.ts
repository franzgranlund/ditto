export type ContextType = "teams-call" | "phone-call" | "email" | "teams-chat" | "meeting" | "other";
export type SearchScope = "all" | "contact-people" | "context-people";
export type SearchStatus = "open" | "completed" | "all";
export type ListMetaField = "due" | "context" | "context-time" | "contacts";

export interface NoteContext {
  type: ContextType;
  people: string[];
  organization?: string;
  email?: string;
  description?: string;
  occurredAt?: string;
}

export interface NoteLink {
  url: string;
  text: string | null;
}

export interface Note {
  id: string;
  parentId: string | null;
  sectionId: string | null;
  title: string;
  bodyHtml: string;
  status: "open" | "completed";
  flagged: boolean;
  dueAt: string | null;
  completedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  context: NoteContext | null;
  contactPeople: string[];
  links: NoteLink[];
  commentCount: number;
}

export interface NoteInput {
  expectedUpdatedAt?: string;
  id?: string;
  parentId?: string | null;
  sectionId?: string | null;
  draftStartedAt?: string;
  title: string;
  bodyHtml: string;
  dueAt?: string | null;
  context?: NoteContext | null;
  contactPeople?: string[];
}

export interface Section {
  id: string;
  name: string;
  sortOrder: number;
}

export interface NoteComment {
  id: string;
  noteId: string;
  bodyHtml: string;
  createdAt: string;
  updatedAt: string;
}

export interface NoteEvent {
  id: string;
  type: "created" | "updated" | "completed" | "reopened" | "flagged" | "unflagged" | "promoted" | "comment_added" | "comment_updated" | "comment_deleted";
  changes: Record<string, unknown>;
  snapshot: Note;
  createdAt: string;
}

export interface AppInfo {
  command: string;
  args: string[];
  version: string;
  buildNumber: string;
}

export interface DittoApi {
  getMcpEnabled(): Promise<boolean>;
  setMcpEnabled(enabled: boolean): Promise<void>;
  getAppInfo(): Promise<AppInfo>;
  listNotes(search?: string, scope?: SearchScope, status?: SearchStatus, exact?: boolean): Promise<Note[]>;
  listPeople(scope: SearchScope): Promise<string[]>;
  listSections(): Promise<Section[]>;
  createSection(name: string): Promise<Section>;
  renameSection(id: string, name: string): Promise<Section>;
  reorderSections(ids: string[]): Promise<Section[]>;
  deleteSection(id: string): Promise<{ count: number }>;
  getNote(id: string): Promise<Note | null>;
  saveNote(note: NoteInput): Promise<Note>;
  toggleNote(id: string): Promise<Note>;
  getOpenDescendantCount(id: string): Promise<number>;
  completeNote(id: string, includeDescendants: boolean): Promise<{ count: number; note: Note }>;
  toggleFlag(id: string): Promise<Note>;
  promoteNote(id: string): Promise<Note>;
  getCompletedCleanupCounts(): Promise<{ olderThan30: number; olderThan10: number; all: number }>;
  trashCompleted(olderThanDays: 30 | 10 | null): Promise<{ count: number }>;
  listTrash(): Promise<Note[]>;
  restoreNote(id: string): Promise<{ count: number }>;
  purgeNote(id: string): Promise<{ count: number }>;
  purgeDeleted(): Promise<{ count: number }>;
  trashNote(id: string): Promise<{ count: number }>;
  getEvents(id: string): Promise<NoteEvent[]>;
  listComments(noteId: string): Promise<NoteComment[]>;
  addComment(noteId: string, bodyHtml: string): Promise<NoteComment>;
  updateComment(id: string, bodyHtml: string, updatedAt?: string): Promise<NoteComment>;
  deleteComment(id: string): Promise<{ noteId: string }>;
  openNoteWindow(id: string | null, draft?: NoteInput): Promise<void>;
  takeWindowDraft(token: string): Promise<NoteInput | null>;
  closeWindow(): Promise<void>;
  onNotesChanged(callback: () => void): () => void;
  exportData(): Promise<{ canceled: boolean; path?: string }>;
  importData(replace: boolean): Promise<{ canceled: boolean }>;
  hideWindow(): Promise<void>;
}
