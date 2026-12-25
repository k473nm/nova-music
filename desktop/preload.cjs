const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("NOVA_DESKTOP", {
  supported: true,
  scan: () => ipcRenderer.invoke("nova:scan-library"),
  chooseFolder: () => ipcRenderer.invoke("nova:choose-folder"),
  thumbnail: (id, size = 256) => ipcRenderer.invoke("nova:thumbnail", String(id), size),
  saveSyncedFile: (name, data) => ipcRenderer.invoke("nova:save-synced-file", { name, data }),
  syncFolder: () => ipcRenderer.invoke("nova:sync-folder"),
  appVersion: () => ipcRenderer.invoke("nova:app-version"),
  build: () => ipcRenderer.invoke("nova:build"),
  openExternal: (url) => ipcRenderer.invoke("nova:open-external", String(url)),
  onLibraryChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("nova:library-changed", listener);
    return () => ipcRenderer.removeListener("nova:library-changed", listener);
  }
});
