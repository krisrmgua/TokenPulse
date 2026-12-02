const { contextBridge, ipcRenderer } = require('electron');
const fixture = require('./fixture.cjs');
const state = structuredClone(fixture.state);
let changed;
const notify = () => { if (changed) changed(structuredClone(state)); };
const noOp = async () => ({ ok: true });
// Methods the panel calls on window.tokenpulse (src/ui/main.ts). Nothing here calls a provider.
const api = {
  getState: async () => structuredClone(state),
  refresh: async () => structuredClone(state),
  setSource: async (id, patch) => {
    Object.assign(state.prefs.sources[id], patch);
    const source = state.sources.find(s => s.id === id);
    for (const key of ['enabled', 'showInTray', 'account']) if (key in patch) source[key] = patch[key];
    notify(); return { ok: true };
  },
  setPrefs: async patch => { Object.assign(state.prefs, patch); notify(); return structuredClone(state); },
  resetPrefs: noOp,
  saveOpenAIKey: noOp,
  deleteOpenAIKey: noOp,
  setOpenAIBalance: noOp,
  openDataDir: noOp,
  openExternal: noOp,
  openNotificationSettings: noOp,
  sendTestNotification: noOp,
  hide: noOp,
  fitHeight: async height => ipcRenderer.send('capture:fit', fixture.width, height),
  quit: noOp,
  onChanged: callback => { changed = callback; return () => {}; },
  onOpened: () => () => {},
};
ipcRenderer.on('capture:update', (_event, patch) => { Object.assign(state, patch); notify(); });
contextBridge.exposeInMainWorld(fixture.bridge, api);
window.addEventListener('error', event => ipcRenderer.send('capture:error', event.message));
window.addEventListener('unhandledrejection', event => ipcRenderer.send('capture:error', String(event.reason)));
