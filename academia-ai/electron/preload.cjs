const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const handler = () => callback();
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('academia', {
  isElectron: true,
  backend: (action, data) => ipcRenderer.invoke('academia:backend', action, data),
  transcribe: (clip, language) => ipcRenderer.invoke('academia:transcribe', clip, language),
  synthesize: (text) => ipcRenderer.invoke('academia:synthesize', text),
  stopSpeech: () => ipcRenderer.send('academia:stopSpeech'),
  setMode: (mode) => ipcRenderer.send('academia:setMode', mode),
  dragPrepare: () => ipcRenderer.send('academia:dragPrepare'),
  dragStart: () => ipcRenderer.send('academia:dragStart'),
  dragMove: () => ipcRenderer.send('academia:dragMove'),
  dragEnd: () => ipcRenderer.send('academia:dragEnd'),
  setPinned: (pinned) => ipcRenderer.send('academia:setPinned', pinned),
  close: () => ipcRenderer.send('academia:close'),
  getShortcut: () => ipcRenderer.invoke('academia:getShortcut'),
  setShortcut: (accelerator) => ipcRenderer.invoke('academia:setShortcut', accelerator),
  onToggle: (callback) => subscribe('academia:toggle', callback),
  onOpen: (callback) => subscribe('academia:open', callback),
  onFocusInput: (callback) => subscribe('academia:focusInput', callback)
});
