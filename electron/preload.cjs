const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('noxchartDesktop', Object.freeze({
  isElectron: true,
  platform: process.platform,
}));
