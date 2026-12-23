import { app, BrowserWindow, globalShortcut, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { session, settings } from './store';
import { IPC_EVENTS } from '../shared/contract';

const PLATFORM_HOST = 'maxp.online';

let mainWindow: BrowserWindow | null = null;
let quitting = false;

/** Only MaxP hosts (the platform or the configured server) may leave the app for the browser. */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const { protocol, hostname } = new URL(rawUrl);
    if (protocol !== 'https:' && protocol !== 'http:') return false;
    const serverHost = new URL(session.serverUrl).hostname;
    return hostname === serverHost || hostname === PLATFORM_HOST || hostname.endsWith(`.${PLATFORM_HOST}`);
  } catch {
    return false;
  }
}

export function createMainWindow(): BrowserWindow {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    titleBarStyle: 'hidden',
    // Matches the light canvas token so the first paint is not a flash of another colour.
    backgroundColor: '#f4f6f5',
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
  const distIndex = path.resolve(__dirname, '../../renderer/index.html');

  windowRef.webContents.on('did-finish-load', () => {
    windowRef.show();
    windowRef.focus();
    void runDiagnosticsIfRequested();
  });

  windowRef.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error(`[Window] failed to load UI: ${errorCode} - ${errorDescription}`);
    if (!windowRef.isDestroyed()) windowRef.loadFile(distIndex).catch(() => {});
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
    windowRef.loadURL('http://localhost:5175').catch(() => windowRef.loadFile(distIndex));
  } else {
    windowRef.loadFile(distIndex);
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