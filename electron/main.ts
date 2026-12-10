import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, shell, Tray } from "electron";
import path from "path";
import { spawn } from "node:child_process";
import fs from "fs";
import { randomUUID } from "crypto";
import { DittoDatabase } from "./database";
import { DittoService } from "./service";
import { startMcp } from "./mcp";
import { MCP_DISABLED, readMcpEnabled, saveMcpEnabled } from "./mcp-preference";

const mcpMode = process.argv.includes("--mcp");
let checkExternalChanges = () => {};

let window: BrowserWindow | null = null;
let tray: Tray | null = null;
let database: DittoDatabase;
let isQuitting = false;
const externalDrafts = new Map<string, unknown>();

// Monochrome 36×36 PNG rendered at 2× for a crisp 18×18 macOS Menu Bar template image.
const trayPngBase64 = "iVBORw0KGgoAAAANSUhEUgAAACQAAAAkCAYAAADhAJiYAAAAcUlEQVR4nO3U2wkAIAwDQPdfWjcQzKNUTcBPyyGpYyTaTPC0QFhwagyFcmEglPq56XmuUr4Bsq4sMv8qkGKrAioFKRLQ36B2pQ4IunCYgP4GnRb4TdDuEguC6+DqkQzEwiTzmF+Z7Vk5ikorjAqXyLIA77XeMJJGBQoAAAAASUVORK5CYII=";

function updateAppSwitcherVisibility() {
  const visibleWindows = BrowserWindow.getAllWindows().filter(browserWindow => !browserWindow.isDestroyed() && browserWindow.isVisible());
  if (process.platform === "darwin") {
    if (visibleWindows.length > 0) {
      if (!app.dock.isVisible()) void app.dock.show();
    } else app.dock.hide();
  } else {
    for (const browserWindow of visibleWindows) browserWindow.setSkipTaskbar(false);
  }
}

function trackWindowVisibility(browserWindow: BrowserWindow) {
  browserWindow.on("show", updateAppSwitcherVisibility);
  browserWindow.on("show", () => checkExternalChanges());
  browserWindow.on("hide", updateAppSwitcherVisibility);
  browserWindow.on("closed", updateAppSwitcherVisibility);
}

async function showAndFocusWindow(browserWindow: BrowserWindow) {
  // Restore regular app activation before asking macOS to bring the window forward.
  if (process.platform === "darwin" && !app.dock.isVisible()) await app.dock.show();
  if (browserWindow.isDestroyed() || isQuitting) return;
  if (browserWindow.isMinimized()) browserWindow.restore();
  browserWindow.show();
  // Finder and the tray menu can open a window while Ditto is in the background.
  if (process.platform === "darwin") app.focus({ steal: true });
  browserWindow.focus();
  updateAppSwitcherVisibility();
}

function showWindow() {
  if (window) void showAndFocusWindow(window);
}

function createWindow() {
  window = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 820,
    minHeight: 600,
    show: false,
    title: "Ditto",
    backgroundColor: "#f6f5f2",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  trackWindowVisibility(window);
  window.removeMenu();
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      window?.hide();
    }
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) void window.loadURL(devUrl);
  else void window.loadFile(path.join(__dirname, "../dist/index.html"));
  window.once("ready-to-show", showWindow);
}

function createNoteWindow(noteId: string | null, draft?: unknown) {
  const draftToken = draft ? randomUUID() : null;
  if (draftToken) externalDrafts.set(draftToken, draft);
  const noteWindow = new BrowserWindow({
    width: 720,
    height: 820,
    minWidth: 560,
    minHeight: 620,
    show: false,
    title: noteId ? "Redigera anteckning · Ditto" : "Ny anteckning · Ditto",
    backgroundColor: "#161521",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  trackWindowVisibility(noteWindow);
  noteWindow.removeMenu();
  noteWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  const query = `external=1${noteId ? `&noteId=${encodeURIComponent(noteId)}` : ""}${draftToken ? `&draftToken=${encodeURIComponent(draftToken)}` : ""}`;
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) void noteWindow.loadURL(`${devUrl}?${query}`);
  else {
    const fileQuery: Record<string, string> = { external: "1" };
    if (noteId) fileQuery.noteId = noteId;
    if (draftToken) fileQuery.draftToken = draftToken;
    void noteWindow.loadFile(path.join(__dirname, "../dist/index.html"), { query: fileQuery });
  }
  noteWindow.once("ready-to-show", () => { void showAndFocusWindow(noteWindow); });
  noteWindow.once("closed", () => { if (draftToken) externalDrafts.delete(draftToken); });
}

function announceNotesChanged() {
  for (const browserWindow of BrowserWindow.getAllWindows()) browserWindow.webContents.send("notes:changed");
}

function getAppInfo() {
  try {
    const metadata = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), "package.json"), "utf8"));
    const buildNumber = metadata.buildNumber ?? metadata.build?.extraMetadata?.buildNumber ?? metadata.build?.buildVersion ?? "0";
    return { version: app.getVersion(), buildNumber: String(buildNumber) };
  } catch {
    return { version: app.getVersion(), buildNumber: "0" };
  }
}

function createTray() {
  const icon = nativeImage.createFromBuffer(Buffer.from(trayPngBase64, "base64"), { scaleFactor: 2 });
  if (icon.isEmpty()) throw new Error("Menu Bar-ikonen kunde inte skapas");
  if (process.platform === "darwin") icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip("Ditto");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Ny anteckning", accelerator: "CommandOrControl+N", click: () => createNoteWindow(null, { title: "", bodyHtml: "", dueAt: null, context: null, contactPeople: [], parentId: null, draftStartedAt: new Date().toISOString() }) },
    { label: "Öppna Ditto", click: showWindow },
    { type: "separator" },
    { label: "Avsluta", click: () => { isQuitting = true; app.quit(); } },
  ]));
  tray.on("click", showWindow);
}

function registerIpc(service: DittoService) {
  ipcMain.handle("mcp:get-enabled", () => readMcpEnabled(app.getPath("userData")));
  ipcMain.handle("mcp:set-enabled", (_event, enabled: unknown) => {
    if (typeof enabled !== "boolean") throw new Error("Ogiltigt MCP-läge");
    saveMcpEnabled(app.getPath("userData"), enabled);
  });
  for (const [name, operation] of Object.entries(service.tools)) {
    ipcMain.handle(name, (_event, args) => {
      const result = service.invoke(name as keyof typeof service.tools, args);
      if (operation.access !== "read") announceNotesChanged();
      return result;
    });
  }
  ipcMain.handle("app:get-info", () => {
    const args = app.isPackaged ? [] : [app.getAppPath()];
    if (app.commandLine.hasSwitch("user-data-dir")) args.push("--user-data-dir=" + app.getPath("userData"));
    return { ...getAppInfo(), command: process.execPath, args };
  });
  ipcMain.handle("notes:people", (_event, scope) => database.listPeople(scope));
  ipcMain.handle("sections:delete", (_event, id) => {
    const result = database.deleteSection(id);
    announceNotesChanged();
    return result;
  });
  ipcMain.handle("notes:get", (_event, id) => database.get(id));
  ipcMain.handle("notes:toggle", (_event, id) => {
    const note = database.write(() => database.toggle(id));
    announceNotesChanged();
    return note;
  });
  ipcMain.handle("notes:open-descendant-count", (_event, id) => database.openDescendantCount(id));
  ipcMain.handle("notes:complete", (_event, id, includeDescendants) => {
    const result = database.complete(id, includeDescendants);
    announceNotesChanged();
    return result;
  });
  ipcMain.handle("notes:toggle-flag", (_event, id) => {
    const note = database.write(() => database.toggleFlag(id));
    announceNotesChanged();
    return note;
  });
  ipcMain.handle("notes:completed-cleanup-counts", () => database.completedCleanupCounts());
  ipcMain.handle("notes:trash-completed", (_event, olderThanDays) => {
    const result = database.trashCompleted(olderThanDays);
    announceNotesChanged();
    return result;
  });
  ipcMain.handle("notes:purge-one", (_event, id) => {
    const result = database.purgeNote(id);
    announceNotesChanged();
    return result;
  });
  ipcMain.handle("notes:purge-deleted", () => {
    const result = database.purgeDeleted();
    announceNotesChanged();
    return result;
  });
  ipcMain.handle("comments:delete", (_event, id) => {
    const result = database.deleteComment(id);
    announceNotesChanged();
    return result;
  });
  ipcMain.handle("window:hide", () => window?.hide());
  ipcMain.handle("window:close", (event) => BrowserWindow.fromWebContents(event.sender)?.close());
  ipcMain.handle("note:open-window", (_event, id, draft) => createNoteWindow(id, draft));
  ipcMain.handle("note:take-window-draft", (_event, token) => {
    return externalDrafts.get(token) ?? null;
  });
  ipcMain.handle("data:export", async () => {
    const result = await dialog.showSaveDialog(window!, {
      title: "Exportera Ditto-data",
      defaultPath: `ditto-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: "Ditto-backup", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    fs.writeFileSync(result.filePath, JSON.stringify(database.exportData(), null, 2), "utf8");
    return { canceled: false, path: result.filePath };
  });
  ipcMain.handle("data:import", async (_event, replace: boolean) => {
    const result = await dialog.showOpenDialog(window!, {
      title: "Importera Ditto-data",
      properties: ["openFile"],
      filters: [{ name: "Ditto-backup", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const payload = JSON.parse(fs.readFileSync(result.filePaths[0], "utf8"));
    database.importData(payload, replace);
    announceNotesChanged();
    return { canceled: false };
  });
}

if (mcpMode && process.platform === "darwin") app.setActivationPolicy("prohibited");
// Finder can send its reopen event to any running copy of the bundle, including
// a headless MCP server. Only interactive processes participate in this lock.
const ownsUi = !mcpMode && (process.platform !== "darwin" || app.requestSingleInstanceLock());
if (!mcpMode && !ownsUi) app.quit();
if (ownsUi) {
  app.on("second-instance", showWindow);
  app.on("activate", showWindow);
}
if (mcpMode || ownsUi) app.whenReady().then(() => {
  const profile = app.getPath("userData");
  const mcpEnabled = () => readMcpEnabled(profile);
  if (mcpMode && !mcpEnabled()) {
    console.error(MCP_DISABLED);
    app.exit(1);
    return;
  }
  const readonly = mcpMode && process.argv.includes("--read-only");
  database = new DittoDatabase(path.join(profile, "ditto.sqlite"), readonly);
  const service = new DittoService(database);
  if (mcpMode) {
    if (process.platform === "darwin") {
      app.on("activate", () => {
        const args = app.isPackaged ? [] : [app.getAppPath()];
        if (app.commandLine.hasSwitch("user-data-dir")) args.push("--user-data-dir=" + profile);
        // Launch Services grants foreground activation to the new GUI instance.
        const bundle = path.resolve(path.dirname(process.execPath), "../..");
        const child = spawn("/usr/bin/open", ["-n", "-a", bundle, "--args", ...args], { stdio: "ignore" });
        child.on("error", error => console.error("Kunde inte öppna Ditto:", error));
        child.unref();
      });
    }
    const info = getAppInfo();
    const server = startMcp(service, info.version + "+" + info.buildNumber, readonly, mcpEnabled);
    const stop = () => { void server.close().finally(() => app.quit()); };
    process.stdin.once("end", stop);
    process.once("SIGTERM", stop);
    return;
  }
  let version = database.dataVersion();
  checkExternalChanges = () => {
    const next = database.dataVersion();
    if (version !== next) { version = next; announceNotesChanged(); }
  };
  const timer = setInterval(() => {
    if (BrowserWindow.getAllWindows().some(w => w.isVisible())) checkExternalChanges();
  }, 500);
  app.once("before-quit", () => { isQuitting = true; clearInterval(timer); });
  registerIpc(service);
  createWindow();
  createTray();
  globalShortcut.register("Alt+Space", showWindow);
}).catch(error => { console.error(error); app.exit(1); });

app.on("window-all-closed", () => { /* Ditto fortsätter i Menu Bar/System Tray. */ });
app.on("will-quit", () => { database?.close(); if (!mcpMode) globalShortcut.unregisterAll(); });
