const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickImage: () => ipcRenderer.invoke('pick-image'),
});
