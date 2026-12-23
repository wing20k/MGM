// Motion Graphics Maker — macOS Electron desktop shell.
// Starts the local Express server silently in-process (zero Terminal), registers
// Electron's built-in Chromium as the CDP frame renderer, wires native macOS menus,
// folder picker, Dock progress bar, and single-instance focus.
import { app, BrowserWindow, dialog, Menu, shell } from "electron";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElectronRenderBackend } from "./renderWorker.mjs";
import { backUpOlderData } from "../graphics/lib/dataBackup.mjs";
import { DEFAULT_DATA_DIR } from "../graphics/lib/platform/mac.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");

app.setName("Motion Graphics Maker");

// Match headless export colour profile and font hinting so live preview === export.
app.commandLine.appendSwitch("force-color-profile", "srgb");
app.commandLine.appendSwitch("font-render-hinting", "none");

// Before anything writes to the data folder (the single-instance lock and the browser keep files there too): a copy of
// an older version's data, so a Mac that goes back to 3.x can restore it.
backUpOlderData(process.env.MGM_DATA_DIR ?? DEFAULT_DATA_DIR);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

// Configure environment before importing server.mjs
process.env.MGM_ELECTRON = "1";
process.env.MGM_USE_DIST = "1";
process.env.NO_OPEN = "1";
// Where this app is, for Resolve's script (written by the server at start).
if (app.isPackaged && !process.env.MGM_APP_BUNDLE) process.env.MGM_APP_BUNDLE = path.resolve(process.execPath, "..", "..", "..");

const bundledBinDir = app.isPackaged
  ? path.join(process.resourcesPath, "bin")
  : path.join(appRoot, "desktop", "bin");
const bundledFfmpeg = path.join(bundledBinDir, "ffmpeg");
const bundledFfprobe = path.join(bundledBinDir, "ffprobe");
if (!process.env.MGM_FFMPEG && fs.existsSync(bundledFfmpeg)) process.env.MGM_FFMPEG = bundledFfmpeg;
if (!process.env.MGM_FFPROBE && fs.existsSync(bundledFfprobe)) process.env.MGM_FFPROBE = bundledFfprobe;
if (!process.env.MGM_TRANSCRIBE) process.env.MGM_TRANSCRIBE = path.join(bundledBinDir, "transcribe");

let mainWindow = null;
let serverOrigin = null;
let serverApi = null;
let allowQuit = false;

const boundsFile = () => path.join(app.getPath("userData"), "window-bounds.json");

const loadBounds = () => {
  try {
    const raw = JSON.parse(fs.readFileSync(boundsFile(), "utf8"));
    if (typeof raw.width === "number" && typeof raw.height === "number") {
      return {
        width: Math.max(1024, Math.min(3840, raw.width)),
        height: Math.max(680, Math.min(2160, raw.height)),
        ...(typeof raw.x === "number" && typeof raw.y === "number" ? { x: raw.x, y: raw.y } : {}),
      };
    }
  } catch {}
  return { width: 1520, height: 960 };
};

const saveBounds = (win) => {
  if (!win || win.isDestroyed() || win.isFullScreen()) return;
  const b = win.getBounds();
  fsp.mkdir(path.dirname(boundsFile()), { recursive: true })
    .then(() => fsp.writeFile(boundsFile(), JSON.stringify(b)))
    .catch(() => {});
};

const installMenu = () => {
  const template = [
    {
      label: app.name,
      submenu: [
        // Settings › About in the window (2 Dec 2026), not Electron's own box.
        {
          label: `About ${app.name}`,
          click: () => {
            showOrCreateWindow();
            void mainWindow?.webContents.executeJavaScript('window.dispatchEvent(new Event("mgm:about"))').catch(() => {});
          },
        },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "delete" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { type: "separator" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Window",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        { role: "front" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};

const showOrCreateWindow = () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return mainWindow;
  }

  const bounds = loadBounds();
  const win = new BrowserWindow({
    ...bounds,
    minWidth: 1024,
    minHeight: 680,
    title: "Motion Graphics Maker",
    backgroundColor: "#14161a",
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow = win;

  let saveTimer = null;
  const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveBounds(win), 400);
  };
  win.on("resize", scheduleSave);
  win.on("move", scheduleSave);
  win.on("closed", () => {
    clearTimeout(saveTimer);
    if (mainWindow === win) mainWindow = null;
  });

  // Open external links (e.g. GitHub Releases) in the user's default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && (!serverOrigin || !url.startsWith(serverOrigin))) {
      void shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  win.once("ready-to-show", () => {
    win.show();
    win.focus();
  });

  if (serverOrigin) {
    void win.loadURL(serverOrigin);
  }
  return win;
};

app.on("second-instance", () => {
  showOrCreateWindow();
});

app.on("activate", () => {
  showOrCreateWindow();
});

app.on("before-quit", (e) => {
  if (allowQuit) return;
  if (serverApi?.isExporting?.()) {
    const choice = dialog.showMessageBoxSync(mainWindow ?? undefined, {
      type: "warning",
      buttons: ["Keep Exporting", "Quit Anyway"],
      defaultId: 0,
      cancelId: 0,
      title: "Export in Progress",
      message: "An export is still running.",
      detail: "Quitting Motion Graphics Maker now will cancel the active export.",
    });
    if (choice === 0) {
      e.preventDefault();
      return;
    }
  }
  allowQuit = true;
});

app.on("window-all-closed", () => {
  // Quit cleanly when the last window closes on macOS so no background server lingers unexpectedly,
  // unless an export is still running (in which case keep the Dock icon alive until done or ⌘Q).
  if (!serverApi?.isExporting?.()) {
    allowQuit = true;
    app.quit();
  }
});

app.whenReady().then(async () => {
  installMenu();

  try {
    const rendererMod = await import("../graphics/lib/renderer.mjs");
    rendererMod.setRenderBackend(createElectronRenderBackend(BrowserWindow));

    serverApi = await import("../graphics/server.mjs");
    serverApi.setDesktopHooks({
      chooseFolder: async (startFolder, prompt) => {
        const res = await dialog.showOpenDialog(mainWindow ?? undefined, {
          title: prompt || "Choose folder",
          defaultPath: startFolder && fs.existsSync(startFolder) ? startFolder : app.getPath("home"),
          properties: ["openDirectory", "createDirectory"],
        });
        return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
      },
      // A podcast episode's audio (18 Dec 2026): `extensions` without dots.
      chooseFile: async (startFolder, prompt, extensions = [], kind = "Audio") => {
        const res = await dialog.showOpenDialog(mainWindow ?? undefined, {
          title: prompt || "Choose a file",
          defaultPath: startFolder && fs.existsSync(startFolder) ? startFolder : app.getPath("home"),
          properties: ["openFile"],
          ...(extensions.length ? { filters: [{ name: kind, extensions }] } : {}),
        });
        return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
      },
      onExportProgress: (p) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setProgressBar(typeof p === "number" && p >= 0 && p <= 1 ? p : -1);
        }
      },
      onQuit: async () => {
        allowQuit = true;
        app.quit();
      },
      showWindow: () => {
        showOrCreateWindow();
      },
      // Version 3's folder, when someone removes it in Settings › Updates.
      trashItem: (p) => shell.trashItem(p),
    });

    const { origin } = await serverApi.serverReady;
    serverOrigin = origin;
    showOrCreateWindow();
  } catch (err) {
    dialog.showErrorBox(
      "Motion Graphics Maker couldn't start",
      err?.stack || err?.message || String(err),
    );
    allowQuit = true;
    app.quit();
  }
});
