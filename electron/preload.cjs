const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('noxchartDesktop', Object.freeze({
  isElectron: true,
  platform: process.platform,
  pickDirectory: (defaultPath) => ipcRenderer.invoke('noxchart:pick-directory', defaultPath),
  printImage: (payload) => ipcRenderer.invoke('noxchart:print-image', payload),
}));
