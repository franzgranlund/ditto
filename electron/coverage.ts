import type { DittoApi } from "./api-types";
import type { DittoService } from "./service";

// Each renderer entry point must map to a registered tool or an explicit exclusion.
export const coverage = {
  getMcpEnabled: "ui-only", setMcpEnabled: "ui-only",
  getAppInfo:"ui-only", listNotes:"ditto_list_notes", listPeople:"ui-only",
  listSections:"ditto_list_sections", createSection:"ditto_create_section",
  renameSection:"ditto_rename_section", reorderSections:"ditto_reorder_sections", deleteSection:"destructive",
  getNote:"ditto_get_note", saveNote:["ditto_create_note","ditto_update_note"],
  toggleNote:"ditto_set_note_status", completeNote:"ditto_set_note_status", toggleFlag:"ditto_set_note_flag",
  getOpenDescendantCount:"ui-only", promoteNote:"ditto_promote_note", getCompletedCleanupCounts:"ui-only",
  trashCompleted:"destructive", listTrash:"ditto_list_trash", restoreNote:"ditto_restore_note",
  purgeNote:"destructive", purgeDeleted:"destructive", trashNote:"ditto_move_note_to_trash",
  getEvents:"ditto_get_note_history", listComments:"ditto_list_comments", addComment:"ditto_add_comment",
  updateComment:"ditto_update_comment", deleteComment:"destructive", openNoteWindow:"ui-only",
  takeWindowDraft:"ui-only", closeWindow:"ui-only", onNotesChanged:"ui-only", exportData:"ui-only",
  importData:"destructive", hideWindow:"ui-only"
} satisfies Record<keyof DittoApi, keyof DittoService["tools"] | (keyof DittoService["tools"])[] | "ui-only" | "destructive">;
