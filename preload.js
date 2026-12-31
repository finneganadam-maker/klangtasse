const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('songlader', {
  getFolder: () => ipcRenderer.invoke('get-folder'),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  start: (job) => ipcRenderer.invoke('start', job),
  cancel: (id) => ipcRenderer.invoke('cancel', id),
  showFile: (file) => ipcRenderer.invoke('show-file', file),
  onEvent: (callback) => ipcRenderer.on('download-event', (_event, data) => callback(data)),
});
