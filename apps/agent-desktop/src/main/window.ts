import { app, BrowserWindow, globalShortcut, Menu, nativeTheme, screen, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { session, settings, windowPlace } from './store';
import { IPC_EVENTS } from '../shared/contract';

let mainWindow: BrowserWindow | null = null;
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

export function createMainWindow(): BrowserWindow {
  const { theme } = settings.get();
  const dark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    ...savedPlace(),
    minWidth: 960,
    minHeight: 640,
    frame: false,
    titleBarStyle: 'hidden',
    // Matches the canvas token so the first paint is not a flash of another colour.
    backgroundColor: dark ? '#0b1413' : '#f4f6f5',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });

  const windowRef = mainWindow;
  if (windowPlace.get()?.maximized) windowRef.maximize();
  const rememberPlace = () =>
    windowPlace.set({ ...windowRef.getNormalBounds(), maximized: windowRef.isMaximized() });
  windowRef.on('resized', rememberPlace);
  windowRef.on('moved', rememberPlace);
  windowRef.on('maximize', rememberPlace);
  windowRef.on('unmaximize', rememberPlace);

  const distIndex = path.resolve(__dirname, '../../renderer/index.html');
  const loadInterface = () => windowRef.loadFile(distIndex, { query: { theme: dark ? 'dark' : 'light' } });

  windowRef.webContents.on('did-finish-load', () => {
    windowRef.show();
    windowRef.focus();
    void runDiagnosticsIfRequested();
  });

  windowRef.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error(`[Window] failed to load UI: ${errorCode} - ${errorDescription}`);
    if (!windowRef.isDestroyed()) loadInterface().catch(() => {});
  });

  // The renderer is our own bundled code: nothing may open a new window or navigate away.
  windowRef.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  windowRef.webContents.on('will-navigate', (event, url) => {
    if (url === windowRef.webContents.getURL()) return; // a reload
    // Includes file:// — a page dropped on the window would otherwise inherit the bridge.
    event.preventDefault();
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
  });
  windowRef.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  if (process.env.NODE_ENV === 'development') {
    windowRef.loadURL('http://localhost:5175').catch(loadInterface);
  } else {
    void loadInterface();
  }

  // Closing hides to the tray (unless the user turned that off); the tray keeps the agent one hotkey away.
  windowRef.on('close', (event) => {
    if (!quitting && settings.get().minimizeToTray) {
      event.preventDefault();
      windowRef.hide();
    }
  });
  windowRef.on('closed', () => {
    mainWindow = null;
  });

  return windowRef;
}

/** Set before `app.quit()` so the hide-on-close guard lets the window actually close. */
export function markQuitting(): void {
  quitting = true;
}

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

export function toggleMainWindow(): void {
  const windowRef = getMainWindow();
  if (!windowRef) return;
  if (windowRef.isVisible() && windowRef.isFocused()) windowRef.hide();
  else focusMainWindow();
}

let toggleShortcut = '';

/** Claims the show/hide hotkey. When it is invalid or taken, the previous one stays in place. */
export function registerToggleShortcut(accelerator: string): boolean {
  if (accelerator === toggleShortcut) return true;
  try {
    if (!globalShortcut.register(accelerator, toggleMainWindow)) return false;
  } catch {
    return false;
  }
  if (toggleShortcut) globalShortcut.unregister(toggleShortcut);
  toggleShortcut = accelerator;
  return true;
}

export const isToggleShortcutActive = (): boolean => toggleShortcut !== '';

/** Electron's default menu carries reload and the developer tools; customers get editing and zoom only. */
export function installMenu(): void {
  if (!app.isPackaged) return;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }] },
    ]),
  );
}

export function sendToRenderer(channel: string, payload?: unknown): void {
  const windowRef = getMainWindow();
  if (windowRef) windowRef.webContents.send(channel, payload);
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