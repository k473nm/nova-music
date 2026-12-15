const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("NOVA_DESKTOP", {
  supported: true,
  scan: () => ipcRenderer.invoke("nova:scan-library"),
  chooseFolder: () => ipcRenderer.invoke("nova:choose-folder")
});
