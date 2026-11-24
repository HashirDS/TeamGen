// Safe bridge between the window and the main process.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = async (ch, ...a) => {
  const r = await ipcRenderer.invoke(ch, ...a);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

contextBridge.exposeInMainWorld('teamx', {
  call,
  onChunk: fn => ipcRenderer.on('ai:chunk', (_e, d) => fn(d)),
  onEvent: fn => ipcRenderer.on('engine:event', (_e, d) => fn(d))
});
