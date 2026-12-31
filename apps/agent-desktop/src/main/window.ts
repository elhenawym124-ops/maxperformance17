import { app, BrowserWindow, globalShortcut, Menu, nativeTheme, screen, shell } from 'electron';
import type { BrowserWindowConstructorOptions } from 'electron';
import path from 'path';
import fs from 'fs';
import { guardBrowserSession } from './browserGuard';
import { bus } from './bus';
import { logWindowErrors } from './log';
import { session, settings, windowPlace } from './store';
import { IPC_EVENTS } from '../shared/contract';
import type { OpenNewWindowOptions } from '../shared/contract';

let mainWindow: BrowserWindow | null = null;
const peerWindows = new Set<BrowserWindow>();
let quitting = false;

/** Web pages open in the user's browser; nothing that could start a program or open a file does. */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const { protocol, hostname } = new URL(rawUrl);
    return protocol === 'https:' || (protocol === 'http:' && hostname === new URL(session.serverUrl).hostname);
  } catch {
    return false;
  }
}

/** Where the window was last left, unless that screen is gone. */
function savedPlace(): { x: number; y: number; width: number; height: number } | null {
  const place = windowPlace.get();
  if (!place) return null;
  const onScreen = screen.getAllDisplays().some(({ workArea }) => {
    const across = Math.min(place.x + place.width, workArea.x + workArea.width) - Math.max(place.x, workArea.x);
    return across > 100 && place.y >= workArea.y - 10 && place.y < workArea.y + workArea.height - 40;
  });
  return onScreen ? { x: place.x, y: place.y, width: place.width, height: place.height } : null;
}

function isDark(): boolean {
  const { theme } = settings.get();
  return theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
}

/** What every window of the app shares. */
export function windowLook(): BrowserWindowConstructorOptions {
  return {
    // Matches the canvas token so the first paint is not a flash of another colour.
    backgroundColor: isDark() ? '#0b1413' : '#f4f6f5',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  };
}

export function loadInterface(
  windowRef: BrowserWindow,
  view = 'main',
  extra?: Record<string, string | undefined>,
): Promise<void> {
  const query: Record<string, string> = { theme: isDark() ? 'dark' : 'light', view };
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) query[k] = v;
    }
  }
  const built = () => windowRef.loadFile(path.resolve(__dirname, '../../renderer/index.html'), { query });
  if (process.env.NODE_ENV !== 'development') return built();
  return windowRef.loadURL(`http://localhost:5175/?${new URLSearchParams(query)}`).catch(built);
}

/** Applies Windows 11 DWM background material cleanly when opted in, degrading silently on older OSes. */
export function applyWindowMaterial(windowRef: BrowserWindow | null, enabled: boolean): void {
  if (!windowRef || windowRef.isDestroyed()) return;
  try {
    if (process.platform === 'win32' && typeof windowRef.setBackgroundMaterial === 'function') {
      windowRef.setBackgroundMaterial(enabled ? 'acrylic' : 'none');
    }
  } catch {
    // Windows 10 or non-DWM environments safely keep solid opaque canvas.
  }
}

export function applyWindowMaterialToAll(enabled: boolean): void {
  applyWindowMaterial(getMainWindow(), enabled);
  for (const win of peerWindows) applyWindowMaterial(win, enabled);
}

/** The interface is our own bundled code: it may not open windows, navigate away or use the device, except to record a dictation. */
export function lockDown(windowRef: BrowserWindow): void {
  const { webContents } = windowRef;
  logWindowErrors(webContents);
  webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (url === webContents.getURL()) return; // a reload
    // Includes file:// — a page dropped on the window would otherwise inherit the bridge.
    event.preventDefault();
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
  });
  // Strict lockdown for embedded in-app browser <webview> guests (Hermes-grade guest isolation).
  webContents.on('will-attach-webview', (event, webPreferences, params) => {
    const partition = String(params.partition || '');
    if (!partition.startsWith('persist:maxp-')) {
      event.preventDefault();
      return;
    }
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
  });
  webContents.on('did-attach-webview', (_event, guestContents) => {
    guardBrowserSession(guestContents.session);
    guestContents.setWindowOpenHandler(({ url }) => {
      if (isAllowedExternalUrl(url)) void guestContents.loadURL(url).catch(() => {});
      return { action: 'deny' };
    });
  });
  webContents.session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const kinds = (permission === 'media' && 'mediaTypes' in details && details.mediaTypes) || [];
    callback(kinds.length === 1 && kinds[0] === 'audio');
  });
}

export function createMainWindow(): BrowserWindow {
  const look = windowLook();
  mainWindow = new BrowserWindow({
    ...look,
    webPreferences: {
      ...look.webPreferences,
      webviewTag: true,
    },
    width: 1280,
    height: 840,
    ...savedPlace(),
    minWidth: 960,
    minHeight: 640,
    frame: false,
    titleBarStyle: 'hidden',
    show: false,
  });

  const windowRef = mainWindow;
  if (settings.get().windowGlass) applyWindowMaterial(windowRef, true);
  if (windowPlace.get()?.maximized) windowRef.maximize();
  const rememberPlace = () =>
    windowPlace.set({ ...windowRef.getNormalBounds(), maximized: windowRef.isMaximized() });
  windowRef.on('resized', rememberPlace);
  windowRef.on('moved', rememberPlace);
  windowRef.on('maximize', rememberPlace);
  windowRef.on('unmaximize', rememberPlace);

  windowRef.webContents.on('did-finish-load', () => {
    windowRef.show();
    windowRef.focus();
    void runDiagnosticsIfRequested();
  });

  windowRef.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error(`[Window] failed to load UI: ${errorCode} - ${errorDescription}`);
    if (!windowRef.isDestroyed()) loadInterface(windowRef).catch(() => {});
  });

  lockDown(windowRef);
  void loadInterface(windowRef);

  // Closing hides to the tray (unless the user turned that off); the tray keeps the agent one hotkey away.
  windowRef.on('close', (event) => {
    if (!quitting && settings.get().minimizeToTray) {
      event.preventDefault();
      windowRef.hide();
    }
  });
  windowRef.on('closed', () => {
    mainWindow = null;
    bus.emit('main-closed');
  });

  return windowRef;
}

/** Opens an independent peer desktop window (Multi-Window for agencies / dual monitors). */
export function createPeerWindow(opts?: OpenNewWindowOptions): BrowserWindow {
  const look = windowLook();
  const base = BrowserWindow.getFocusedWindow() ?? getMainWindow();
  const bounds = base && !base.isDestroyed() ? base.getBounds() : null;
  const peer = new BrowserWindow({
    ...look,
    webPreferences: {
      ...look.webPreferences,
      webviewTag: true,
    },
    width: bounds ? Math.max(980, Math.min(bounds.width, 1280)) : 1180,
    height: bounds ? Math.max(660, Math.min(bounds.height, 840)) : 780,
    x: bounds ? bounds.x + 34 : undefined,
    y: bounds ? bounds.y + 28 : undefined,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    titleBarStyle: 'hidden',
    show: false,
  });

  peerWindows.add(peer);
  if (settings.get().windowGlass) applyWindowMaterial(peer, true);
  lockDown(peer);

  peer.webContents.on('did-finish-load', () => {
    peer.show();
    peer.focus();
  });
  peer.on('closed', () => {
    peerWindows.delete(peer);
  });

  void loadInterface(peer, 'main', {
    agentId: opts?.agentId,
    companyId: opts?.companyId,
  });
  return peer;
}

export function isAppWindowWebContents(id: number): boolean {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.id === id) return true;
  for (const peer of peerWindows) {
    if (!peer.isDestroyed() && peer.webContents.id === id) return true;
  }
  return false;
}

/** Set before `app.quit()` so the hide-on-close guard lets the window actually close. */
export function markQuitting(): void {
  quitting = true;
}

export const isQuitting = (): boolean => quitting;

export function getMainWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

export function focusMainWindow(): void {
  const windowRef = getMainWindow();
  if (!windowRef) return;
  if (windowRef.isMinimized()) windowRef.restore();
  windowRef.show();
  windowRef.focus();
}

let quickShortcut = '';

/** Claims the quick question hotkey. When it is invalid or taken, the previous one stays in place. */
export function registerQuickShortcut(accelerator: string): boolean {
  if (accelerator === quickShortcut) return true;
  try {
    if (!globalShortcut.register(accelerator, () => bus.emit('quick-ask'))) return false;
  } catch {
    return false;
  }
  if (quickShortcut) globalShortcut.unregister(quickShortcut);
  quickShortcut = accelerator;
  return true;
}

export const isQuickShortcutActive = (): boolean => quickShortcut !== '';

/** Electron's default menu carries reload and the developer tools; customers get editing, reload and zoom only. */
export function installMenu(): void {
  if (!app.isPackaged) return;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          {
            label: 'Reload',
            accelerator: 'F5',
            visible: false,
            click: (_item, windowRef) => {
              const focused = windowRef ? BrowserWindow.fromId(windowRef.id) : null;
              focused?.webContents.reload();
            },
          },
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
        ],
      },
    ]),
  );
}

export function sendToRenderer(channel: string, payload?: unknown): void {
  const windowRef = getMainWindow();
  if (windowRef) windowRef.webContents.send(channel, payload);
  for (const peer of peerWindows) {
    if (!peer.isDestroyed()) peer.webContents.send(channel, payload);
  }
}

/**
 * Developer diagnostics: `AGENT_STUDIO_DIAG_DIR=<dir>` writes a screenshot and a bridge check
 * after `AGENT_STUDIO_DIAG_WAIT_MS` (default 2500), then exits. Unused in normal runs.
 */
async function runDiagnosticsIfRequested(): Promise<void> {
  const dir = process.env.AGENT_STUDIO_DIAG_DIR;
  const windowRef = getMainWindow();
  if (!dir || !windowRef) return;
  await new Promise((resolve) => setTimeout(resolve, Number(process.env.AGENT_STUDIO_DIAG_WAIT_MS || 2500)));
  if (windowRef.isDestroyed()) return;
  const contents = windowRef.webContents;
  const evaluate = <T>(script: string) => contents.executeJavaScript(script).catch(() => null) as Promise<T | null>;
  const bridge = await evaluate<string>('typeof window.electronAPI');
  const version = await evaluate<string>('window.electronAPI?.app?.getVersion?.()');
  const errors = await evaluate<string[]>('window.__diagErrors || []');
  const shot = path.join(dir, 'diag.png');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(shot, (await contents.capturePage()).toPNG());
  console.log(`[Diag] electronAPI=${bridge} version=${version} rendererErrors=${JSON.stringify(errors)} screenshot=${shot}`);
  app.exit(0);
}