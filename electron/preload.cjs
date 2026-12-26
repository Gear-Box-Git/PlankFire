const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('plankfireDesktop', {
  fullScreen: on => ipcRenderer.send('full-screen', !!on),
  quit: () => ipcRenderer.send('quit'),
});
