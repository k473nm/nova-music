const { app, BrowserWindow, dialog, ipcMain, protocol } = require("electron");
const fs = require("node:fs/promises");
const { createReadStream } = require("node:fs");
const { Readable } = require("node:stream");
const path = require("node:path");
const { createHash } = require("node:crypto");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "nova-audio",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
]);

const AUDIO_EXTENSIONS = new Set([
  ".mp3", ".m4a", ".wav", ".ogg", ".oga", ".flac", ".aac",
  ".opus", ".wma", ".aiff", ".aif", ".alac"
]);

const MIME_TYPES = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".flac": "audio/flac",
  ".aac": "audio/aac",
  ".opus": "audio/opus",
  ".wma": "audio/x-ms-wma",
  ".aiff": "audio/aiff",
  ".aif": "audio/aiff",
  ".alac": "audio/mp4"
};

let mainWindow;
const trackPaths = new Map();

function foldersFile() {
  return path.join(app.getPath("userData"), "music-folders.json");
}

async function getSavedFolders() {
  try {
    const data = await fs.readFile(foldersFile(), "utf8");
    const folders = JSON.parse(data);
    return Array.isArray(folders) ? folders.filter(folder => typeof folder === "string") : [];
  } catch {
    return [];
  }
}

async function saveFolders(folders) {
  await fs.mkdir(app.getPath("userData"), { recursive: true });
  await fs.writeFile(foldersFile(), JSON.stringify([...new Set(folders)], null, 2), "utf8");
}

async function collectAudioFiles(root) {
  const found = [];
  const pending = [root];

  while (pending.length) {
    const current = pending.pop();

    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        pending.push(fullPath);
        continue;
      }

      if (!entry.isFile() || !AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        continue;
      }

      try {
        const stat = await fs.stat(fullPath);
        found.push({
          path: fullPath,
          name: entry.name,
          relativePath: path.basename(root) + "/" + path.relative(root, fullPath),
          size: stat.size,
          modified: stat.mtimeMs
        });
      } catch {
        // Ignore files that disappear or become unavailable during scanning.
      }
    }
  }

  return found;
}

async function scanSavedFolders() {
  const folders = await getSavedFolders();
  const files = [];

  for (const folder of folders) {
    files.push(...await collectAudioFiles(folder));
  }

  trackPaths.clear();

  const uniqueFiles = [...new Map(files.map(file => [file.path, file])).values()];
  const tracks = uniqueFiles.map(file => {
    const id = createHash("sha256")
      .update(`${file.path}:${file.size}:${file.modified}`)
      .digest("hex")
      .slice(0, 32);
    trackPaths.set(id, file.path);

    return {
      id,
      name: file.name,
      relativePath: file.relativePath,
      size: file.size,
      modified: file.modified,
      mimeType: MIME_TYPES[path.extname(file.name).toLowerCase()] || "application/octet-stream",
      url: `nova-audio://track/${id}`
    };
  });

  tracks.sort((a, b) => a.name.localeCompare(b.name));
  return { tracks, folders };
}

ipcMain.handle("nova:scan-library", () => scanSavedFolders());

ipcMain.handle("nova:choose-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choose your music folders",
    defaultPath: app.getPath("music"),
    properties: ["openDirectory", "createDirectory", "multiSelections"]
  });

  if (result.canceled || !result.filePaths.length) {
    return { canceled: true, tracks: [] };
  }

  const folders = await getSavedFolders();
  folders.push(...result.filePaths);
  await saveFolders(folders);
  return { canceled: false, ...await scanSavedFolders() };
});

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: "#100b0e",
    title: "NOVA Music",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  await mainWindow.loadFile(path.join(__dirname, "..", "www", "index.html"));
}

app.whenReady().then(async () => {
  protocol.handle("nova-audio", async request => {
    const id = new URL(request.url).pathname.slice(1);
    const filePath = trackPaths.get(id);

    if (!filePath) {
      return new Response("Audio file not found", { status: 404 });
    }

    try {
      const extension = path.extname(filePath).toLowerCase();
      const stream = Readable.toWeb(createReadStream(filePath));

      return new Response(stream, {
        headers: {
          "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
          "Cache-Control": "no-store"
        }
      });
    } catch {
      return new Response("Unable to read audio file", { status: 404 });
    }
  });

  await createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
