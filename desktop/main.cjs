const { app, BrowserWindow, dialog, ipcMain, protocol, shell, nativeImage } = require("electron");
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

// Windows media keys and the system media panel use the page's Media Session
app.commandLine.appendSwitch("enable-features", "HardwareMediaKeyHandling");

let mainWindow;
let buildNumber = 0;
const trackPaths = new Map();
const covers = new Map();
let watchers = [];
let watchedKey = "";
let changeTimer;

/* ---------- Folders ---------- */

function foldersFile() {
  return path.join(app.getPath("userData"), "music-folders.json");
}

function syncFolder() {
  return path.join(app.getPath("music"), "NOVA Sync");
}

async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function getSavedFolders() {
  try {
    const data = await fs.readFile(foldersFile(), "utf8");
    const folders = JSON.parse(data);
    return Array.isArray(folders) ? folders.filter(folder => typeof folder === "string" && folder) : [];
  } catch {
    return [];
  }
}

async function saveFolders(folders) {
  await fs.mkdir(app.getPath("userData"), { recursive: true });
  await fs.writeFile(foldersFile(), JSON.stringify([...new Set(folders)], null, 2), "utf8");
}

async function getScanFolders() {
  return [...new Set([...await getSavedFolders(), syncFolder()])];
}

/* ---------- Library scan ---------- */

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
          modified: stat.mtimeMs,
          added: stat.birthtimeMs || stat.mtimeMs
        });
      } catch {
        // Ignore files that disappear or become unavailable during scanning.
      }
    }
  }

  return found;
}

async function scanSavedFolders() {
  const folders = await getScanFolders();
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
      added: file.added,
      mimeType: MIME_TYPES[path.extname(file.name).toLowerCase()] || "application/octet-stream",
      url: `nova-audio://track/${id}`
    };
  });

  tracks.sort((a, b) => a.name.localeCompare(b.name));
  armWatchers(folders);
  return { tracks, folders };
}

function armWatchers(folders) {
  const key = folders.join("|");
  if (key === watchedKey) return;
  watchedKey = key;

  for (const watcher of watchers) {
    try { watcher.close(); } catch { /* already closed */ }
  }
  watchers = [];

  for (const folder of folders) {
    try {
      const watcher = require("node:fs").watch(folder, { recursive: true }, () => {
        clearTimeout(changeTimer);
        changeTimer = setTimeout(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send("nova:library-changed");
          }
        }, 1400);
      });
      watcher.on("error", () => { /* folder removed or unavailable */ });
      watchers.push(watcher);
    } catch {
      // The folder is missing or cannot be watched; scanning still works.
    }
  }
}

/* ---------- Covers from the audio files ---------- */

async function readBytes(handle, position, length) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
}

function sniffMime(bytes) {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  return "image/jpeg";
}

async function mp3Picture(handle) {
  const head = await readBytes(handle, 0, 10);
  if (head.length < 10 || head.toString("latin1", 0, 3) !== "ID3") return null;
  const version = head[3];
  if (version !== 2 && version !== 3 && version !== 4) return null;
  const size = ((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f);
  if (size <= 0 || size > 30 * 1024 * 1024) return null;

  const tag = await readBytes(handle, 10, size);
  const v22 = version === 2;
  const idLen = v22 ? 3 : 4;
  const headLen = v22 ? 6 : 10;
  let pos = 0;

  while (pos + headLen <= tag.length) {
    if (tag[pos] === 0) break; // padding
    const id = tag.toString("latin1", pos, pos + idLen);
    let frameSize;
    if (v22) frameSize = (tag[pos + 3] << 16) | (tag[pos + 4] << 8) | tag[pos + 5];
    else if (version === 4) frameSize = ((tag[pos + 4] & 0x7f) << 21) | ((tag[pos + 5] & 0x7f) << 14) | ((tag[pos + 6] & 0x7f) << 7) | (tag[pos + 7] & 0x7f);
    else frameSize = tag.readUInt32BE(pos + 4);
    if (frameSize <= 0) break;

    const start = pos + headLen;
    const end = start + frameSize;
    if (end > tag.length) break;

    if (id === "APIC" || id === "PIC") {
      let p = start;
      const encoding = tag[p++];
      if (id === "PIC") {
        p += 3;
      } else {
        const mimeEnd = tag.indexOf(0, p);
        if (mimeEnd < 0 || mimeEnd > end) { pos = end; continue; }
        p = mimeEnd + 1;
      }
      p += 1; // picture type
      if (encoding === 1 || encoding === 2) {
        while (p + 1 < end && !(tag[p] === 0 && tag[p + 1] === 0)) p += 2;
        p += 2;
      } else {
        while (p < end && tag[p] !== 0) p++;
        p += 1;
      }
      if (p <= end - 8) {
        const data = tag.subarray(p, end);
        return { data: Buffer.from(data), mime: sniffMime(data) };
      }
    }
    pos = end;
  }
  return null;
}

async function flacPicture(handle, fileSize) {
  const magic = await readBytes(handle, 0, 4);
  if (magic.toString("latin1") !== "fLaC") return null;
  let offset = 4;

  while (offset + 4 <= fileSize) {
    const header = await readBytes(handle, offset, 4);
    if (header.length < 4) return null;
    const last = (header[0] & 0x80) !== 0;
    const type = header[0] & 0x7f;
    const length = (header[1] << 16) | (header[2] << 8) | header[3];
    offset += 4;

    if (type === 6) {
      if (length <= 32 || length > 30 * 1024 * 1024) return null;
      const block = await readBytes(handle, offset, length);
      if (block.length < 32) return null;
      let p = 4;
      const mimeLen = block.readUInt32BE(p); p += 4 + mimeLen;
      if (p + 4 > block.length) return null;
      const descLen = block.readUInt32BE(p); p += 4 + descLen;
      p += 16;
      if (p + 4 > block.length) return null;
      const dataLen = block.readUInt32BE(p); p += 4;
      if (dataLen <= 0 || p + dataLen > block.length) return null;
      const data = block.subarray(p, p + dataLen);
      return { data: Buffer.from(data), mime: sniffMime(data) };
    }

    offset += length;
    if (last) break;
  }
  return null;
}

async function m4aPicture(handle, fileSize) {
  const find = async (start, end, depth) => {
    if (depth > 6) return null;
    let pos = start;
    while (pos + 8 <= end) {
      const header = await readBytes(handle, pos, 8);
      if (header.length < 8) return null;
      let size = header.readUInt32BE(0);
      const type = header.toString("latin1", 4, 8);
      let headerSize = 8;
      if (size === 1) {
        const ext = await readBytes(handle, pos + 8, 8);
        if (ext.length < 8) return null;
        size = Number(ext.readBigUInt64BE(0));
        headerSize = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerSize) return null;
      const bodyStart = pos + headerSize;
      const bodyEnd = Math.min(pos + size, end);

      if (type === "moov" || type === "udta" || type === "ilst") {
        const hit = await find(bodyStart, bodyEnd, depth + 1);
        if (hit) return hit;
      } else if (type === "meta") {
        const hit = await find(bodyStart + 4, bodyEnd, depth + 1);
        if (hit) return hit;
      } else if (type === "covr") {
        let p = bodyStart;
        while (p + 16 <= bodyEnd) {
          const dh = await readBytes(handle, p, 8);
          const dsize = dh.readUInt32BE(0);
          const dtype = dh.toString("latin1", 4, 8);
          if (dsize < 8) return null;
          if (dtype === "data" && dsize > 16) {
            const data = await readBytes(handle, p + 16, Math.min(dsize - 16, 16 * 1024 * 1024));
            if (data.length >= 8) return { data: Buffer.from(data), mime: sniffMime(data) };
          }
          p += dsize;
        }
        return null;
      }
      pos = bodyEnd;
    }
    return null;
  };
  return find(0, fileSize, 0);
}

async function loadCover(filePath, size) {
  let handle;
  try {
    handle = await fs.open(filePath, "r");
    const stat = await handle.stat();
    const ext = path.extname(filePath).toLowerCase();
    let picture = null;
    if (ext === ".mp3") picture = await mp3Picture(handle);
    else if (ext === ".flac") picture = await flacPicture(handle, stat.size);
    else if (ext === ".m4a" || ext === ".mp4" || ext === ".aac" || ext === ".alac") picture = await m4aPicture(handle, stat.size);
    if (!picture) return "";
    const image = nativeImage.createFromBuffer(picture.data);
    if (image.isEmpty()) return "";
    const width = Math.max(32, Math.min(Number(size) || 256, 800));
    const resized = image.resize({ width, height: width, quality: "good" });
    return "data:image/jpeg;base64," + resized.toJPEG(82).toString("base64");
  } catch {
    return "";
  } finally {
    try { await handle?.close(); } catch { /* already closed */ }
  }
}

/* ---------- Synced files from the account ---------- */

function safeFileName(name) {
  const base = path.basename(String(name || "song.mp3")).replace(/[\\/:*?"<>|]/g, "_").trim();
  const withExt = AUDIO_EXTENSIONS.has(path.extname(base).toLowerCase()) ? base : base + ".mp3";
  return withExt.slice(-180) || "song.mp3";
}

ipcMain.handle("nova:scan-library", () => scanSavedFolders());

ipcMain.handle("nova:choose-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "انتخاب پوشه‌های موسیقی",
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

ipcMain.handle("nova:thumbnail", async (_event, id, size) => {
  const key = `${id}@${Number(size) || 256}`;
  if (covers.has(key)) return covers.get(key);
  const filePath = trackPaths.get(String(id));
  if (!filePath) return "";
  const data = await loadCover(filePath, size);
  if (covers.size > 160) covers.clear();
  covers.set(key, data);
  return data;
});

ipcMain.handle("nova:save-synced-file", async (_event, payload) => {
  const folder = syncFolder();
  await fs.mkdir(folder, { recursive: true });
  const bytes = Buffer.from(payload?.data || []);
  let fileName = safeFileName(payload?.name);
  let target = path.join(folder, fileName);

  if (await pathExists(target)) {
    const stat = await fs.stat(target).catch(() => null);
    if (stat && stat.size === bytes.length) {
      return { saved: true, exists: true, path: target, name: fileName };
    }
    const ext = path.extname(fileName);
    const stem = fileName.slice(0, fileName.length - ext.length);
    for (let i = 2; i < 1000; i++) {
      fileName = `${stem} (${i})${ext}`;
      target = path.join(folder, fileName);
      if (!(await pathExists(target))) break;
    }
  }

  const temp = target + ".part";
  await fs.writeFile(temp, bytes);
  await fs.rename(temp, target);
  return { saved: true, exists: false, path: target, name: fileName };
});

ipcMain.handle("nova:sync-folder", () => syncFolder());
ipcMain.handle("nova:app-version", () => app.getVersion());
ipcMain.handle("nova:build", () => buildNumber);
ipcMain.handle("nova:open-external", (_event, url) => {
  if (typeof url === "string" && /^https?:\/\//i.test(url)) shell.openExternal(url);
  return true;
});

/* ---------- Window ---------- */

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: "#120b10",
    title: "NOVA Music",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  // Links to the website or to an installer open in the normal browser
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (/^https?:\/\//i.test(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  await mainWindow.loadFile(path.join(__dirname, "..", "www", "index.html"));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    // First launch: the normal Music folder is the starting library
    if (!(await pathExists(foldersFile()))) {
      await saveFolders([app.getPath("music")]);
    }
    await fs.mkdir(syncFolder(), { recursive: true }).catch(() => {});

    // The build number is written by the Windows workflow; it is used for update checks
    try {
      const info = JSON.parse(await fs.readFile(path.join(__dirname, "..", "www", "build.json"), "utf8"));
      buildNumber = Number(info.build) || 0;
    } catch {
      buildNumber = 0;
    }

    protocol.handle("nova-audio", async request => {
      const id = new URL(request.url).pathname.slice(1);
      const filePath = trackPaths.get(id);

      if (!filePath) {
        return new Response("Audio file not found", { status: 404 });
      }

      try {
        const stat = await fs.stat(filePath);
        const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
        const range = request.headers.get("range");

        if (range) {
          const match = /bytes=(\d*)-(\d*)/.exec(range);
          let start = match && match[1] ? Number(match[1]) : 0;
          let end = match && match[2] ? Number(match[2]) : stat.size - 1;
          if (!Number.isFinite(start) || start < 0) start = 0;
          if (!Number.isFinite(end) || end >= stat.size) end = stat.size - 1;
          if (start > end || start >= stat.size) {
            return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${stat.size}` } });
          }
          const stream = Readable.toWeb(createReadStream(filePath, { start, end }));
          return new Response(stream, {
            status: 206,
            headers: {
              "Content-Type": type,
              "Content-Length": String(end - start + 1),
              "Content-Range": `bytes ${start}-${end}/${stat.size}`,
              "Accept-Ranges": "bytes",
              "Cache-Control": "no-store"
            }
          });
        }

        const stream = Readable.toWeb(createReadStream(filePath));
        return new Response(stream, {
          headers: {
            "Content-Type": type,
            "Content-Length": String(stat.size),
            "Accept-Ranges": "bytes",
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
    for (const watcher of watchers) {
      try { watcher.close(); } catch { /* already closed */ }
    }
    if (process.platform !== "darwin") app.quit();
  });
}
