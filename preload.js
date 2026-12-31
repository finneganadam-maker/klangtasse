const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('klangtasse', {
  getState: () => ipcRenderer.invoke('get-state'),
  enterCode: (code) => ipcRenderer.invoke('enter-code', code),
  unlockProfile: (id, password) => ipcRenderer.invoke('unlock-profile', id, password),
  createProfile: (name, password) => ipcRenderer.invoke('create-profile', name, password),
  history: (id) => ipcRenderer.invoke('history', id),
  clearHistory: (id) => ipcRenderer.invoke('clear-history', id),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  start: (job) => ipcRenderer.invoke('start', job),
  cancel: (id) => ipcRenderer.invoke('cancel', id),
  paste: () => ipcRenderer.invoke('paste'),
  dragFile: (file) => ipcRenderer.send('drag-file', file),
  showFile: (file) => ipcRenderer.invoke('show-file', file),
  onEvent: (callback) => ipcRenderer.on('download-event', (_event, data) => callback(data)),
});
