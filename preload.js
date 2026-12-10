const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickImage: () => ipcRenderer.invoke('pick-image'),
  createFaceEmbedding: (pixels) => ipcRenderer.invoke('create-face-embedding', pixels),
});
