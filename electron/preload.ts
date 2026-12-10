import type { NoteInput, DittoApi } from "./api-types";
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("ditto", {
  getAppInfo: () => ipcRenderer.invoke("app:get-info"),
  getMcpEnabled: () => ipcRenderer.invoke("mcp:get-enabled"),
  setMcpEnabled: (enabled: boolean) => ipcRenderer.invoke("mcp:set-enabled", enabled),
  listNotes: (search?: string, scope?: string, status?: string, exact?: boolean) => ipcRenderer.invoke("ditto_list_notes", {search,scope,status,exact}),
  listPeople: (scope: string) => ipcRenderer.invoke("notes:people", scope),
  listSections: () => ipcRenderer.invoke("ditto_list_sections", {}),
  createSection: (name: string) => ipcRenderer.invoke("ditto_create_section", {name}),
  renameSection: (id: string, name: string) => ipcRenderer.invoke("ditto_rename_section", {id,name}),
  reorderSections: (ids: string[]) => ipcRenderer.invoke("ditto_reorder_sections", {ids}),
  deleteSection: (id: string) => ipcRenderer.invoke("sections:delete", id),
  getNote: (id: string) => ipcRenderer.invoke("notes:get", id),
  saveNote: (note: NoteInput) => {
    const { id, expectedUpdatedAt, draftStartedAt, parentId, ...fields } = note;
    return id
      ? ipcRenderer.invoke("ditto_update_note", { ...fields, id, updatedAt: expectedUpdatedAt })
      : ipcRenderer.invoke("ditto_create_note", { ...fields, parentId });
  },
  toggleNote: (id: string) => ipcRenderer.invoke("notes:toggle", id),
  getOpenDescendantCount: (id: string) => ipcRenderer.invoke("notes:open-descendant-count", id),
  completeNote: (id: string, includeDescendants: boolean) => ipcRenderer.invoke("notes:complete", id, includeDescendants),
  toggleFlag: (id: string) => ipcRenderer.invoke("notes:toggle-flag", id),
  promoteNote: (id: string) => ipcRenderer.invoke("ditto_promote_note", {id}),
  getCompletedCleanupCounts: () => ipcRenderer.invoke("notes:completed-cleanup-counts"),
  trashCompleted: (olderThanDays: 30 | 10 | null) => ipcRenderer.invoke("notes:trash-completed", olderThanDays),
  listTrash: () => ipcRenderer.invoke("ditto_list_trash", {}),
  restoreNote: (id: string) => ipcRenderer.invoke("ditto_restore_note", {id}),
  purgeNote: (id: string) => ipcRenderer.invoke("notes:purge-one", id),
  purgeDeleted: () => ipcRenderer.invoke("notes:purge-deleted"),
  trashNote: (id: string) => ipcRenderer.invoke("ditto_move_note_to_trash", {id}),
  getEvents: (id: string) => ipcRenderer.invoke("ditto_get_note_history", {id}),
  listComments: (noteId: string) => ipcRenderer.invoke("ditto_list_comments", {id:noteId}),
  addComment: (noteId: string, bodyHtml: string) => ipcRenderer.invoke("ditto_add_comment", {id:noteId,bodyHtml}),
  updateComment: (id: string, bodyHtml: string, updatedAt?: string) => ipcRenderer.invoke("ditto_update_comment", {id,bodyHtml,updatedAt}),
  deleteComment: (id: string) => ipcRenderer.invoke("comments:delete", id),
  openNoteWindow: (id: string, draft?: unknown) => ipcRenderer.invoke("note:open-window", id, draft),
  takeWindowDraft: (token: string) => ipcRenderer.invoke("note:take-window-draft", token),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  onNotesChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("notes:changed", listener);
    return () => ipcRenderer.removeListener("notes:changed", listener);
  },
  exportData: () => ipcRenderer.invoke("data:export"),
  importData: (replace: boolean) => ipcRenderer.invoke("data:import", replace),
  hideWindow: () => ipcRenderer.invoke("window:hide"),
} satisfies DittoApi);
