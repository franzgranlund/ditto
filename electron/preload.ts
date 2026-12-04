import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("ditto", {
  getAppInfo: () => ipcRenderer.invoke("app:get-info"),
  listNotes: (search?: string, scope?: string, status?: string, exact?: boolean) => ipcRenderer.invoke("notes:list", search, scope, status, exact),
  listPeople: (scope: string) => ipcRenderer.invoke("notes:people", scope),
  listSections: () => ipcRenderer.invoke("sections:list"),
  createSection: (name: string) => ipcRenderer.invoke("sections:create", name),
  renameSection: (id: string, name: string) => ipcRenderer.invoke("sections:rename", id, name),
  reorderSections: (ids: string[]) => ipcRenderer.invoke("sections:reorder", ids),
  deleteSection: (id: string) => ipcRenderer.invoke("sections:delete", id),
  getNote: (id: string) => ipcRenderer.invoke("notes:get", id),
  saveNote: (note: unknown) => ipcRenderer.invoke("notes:save", note),
  toggleNote: (id: string) => ipcRenderer.invoke("notes:toggle", id),
  getOpenDescendantCount: (id: string) => ipcRenderer.invoke("notes:open-descendant-count", id),
  completeNote: (id: string, includeDescendants: boolean) => ipcRenderer.invoke("notes:complete", id, includeDescendants),
  toggleFlag: (id: string) => ipcRenderer.invoke("notes:toggle-flag", id),
  promoteNote: (id: string) => ipcRenderer.invoke("notes:promote", id),
  getCompletedCleanupCounts: () => ipcRenderer.invoke("notes:completed-cleanup-counts"),
  trashCompleted: (olderThanDays: 30 | 10 | null) => ipcRenderer.invoke("notes:trash-completed", olderThanDays),
  listTrash: () => ipcRenderer.invoke("notes:trash-list"),
  restoreNote: (id: string) => ipcRenderer.invoke("notes:restore", id),
  purgeNote: (id: string) => ipcRenderer.invoke("notes:purge-one", id),
  purgeDeleted: () => ipcRenderer.invoke("notes:purge-deleted"),
  trashNote: (id: string) => ipcRenderer.invoke("notes:trash", id),
  getEvents: (id: string) => ipcRenderer.invoke("notes:events", id),
  listComments: (noteId: string) => ipcRenderer.invoke("comments:list", noteId),
  addComment: (noteId: string, bodyHtml: string) => ipcRenderer.invoke("comments:add", noteId, bodyHtml),
  updateComment: (id: string, bodyHtml: string) => ipcRenderer.invoke("comments:update", id, bodyHtml),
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
});
