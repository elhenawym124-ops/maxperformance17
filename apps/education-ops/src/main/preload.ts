import { contextBridge, ipcRenderer } from 'electron';

// Channels are literal here on purpose: a sandboxed preload cannot import local modules.
const CH = {
  LOGIN: 'auth:login',
  LOGOUT: 'auth:logout',
  GET_AUTH_STATE: 'auth:get-auth-state',
  API_REQUEST: 'api:request',
  APP_VERSION: 'app:version',
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_TOGGLE_MAXIMIZE: 'window:toggle-maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:is-maximized',
  CHECK_FOR_UPDATES: 'update:check',
  QUIT_AND_INSTALL: 'update:quit-and-install',
  SAVE_CSV: 'file:save-csv',
  SAVE_PDF: 'file:save-pdf',
};

contextBridge.exposeInMainWorld('maxpOps', {
  login: (data: { email: string; password: string; serverUrl?: string }) => ipcRenderer.invoke(CH.LOGIN, data),
  logout: () => ipcRenderer.invoke(CH.LOGOUT),
  getAuthState: () => ipcRenderer.invoke(CH.GET_AUTH_STATE),
  request: (req: { method: string; path: string; params?: Record<string, unknown>; body?: unknown }) =>
    ipcRenderer.invoke(CH.API_REQUEST, req),
  getVersion: () => ipcRenderer.invoke(CH.APP_VERSION),
  windowMinimize: () => ipcRenderer.invoke(CH.WINDOW_MINIMIZE),
  windowToggleMaximize: () => ipcRenderer.invoke(CH.WINDOW_TOGGLE_MAXIMIZE),
  windowClose: () => ipcRenderer.invoke(CH.WINDOW_CLOSE),
  windowIsMaximized: () => ipcRenderer.invoke(CH.WINDOW_IS_MAXIMIZED),
  checkForUpdates: () => ipcRenderer.invoke(CH.CHECK_FOR_UPDATES),
  quitAndInstallUpdate: () => ipcRenderer.invoke(CH.QUIT_AND_INSTALL),
  onUpdateStatus: (callback: (data: any) => void) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on('update:status', listener);
    return () => ipcRenderer.removeListener('update:status', listener);
  },
  saveCsv: (payload: { filename: string; content: string }) => ipcRenderer.invoke(CH.SAVE_CSV, payload),
  savePdf: (payload: { filename?: string }) => ipcRenderer.invoke(CH.SAVE_PDF, payload),
});
