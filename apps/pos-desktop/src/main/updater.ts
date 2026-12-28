import { app } from 'electron';
import { autoUpdater } from 'electron-updater';

const FIRST_CHECK_MS = 10_000;
const CHECK_MS = 60 * 60_000;
let ready: string | null = null;

/** The version downloaded and waiting, or null. */
export const readyVersion = (): string | null => ready;

/**
 * Downloads quietly. It is installed when someone asks for it between shifts, or when the
 * window is closed; never in the middle of a sale. Turning Windows off installs nothing,
 * which is why the screen that opens a shift offers it.
 */
export function initUpdater(onReady: (version: string) => void): void {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', ({ version }) => {
    ready = version;
    onReady(version);
  });
  autoUpdater.on('error', (err) => console.warn('[Updater]', err.message));
  const check = () => void autoUpdater.checkForUpdates().then((found) => found?.downloadPromise).catch(() => {});
  setTimeout(check, FIRST_CHECK_MS);
  setInterval(check, CHECK_MS);
}

/** Silent, and opens the program again. What was sold and not sent yet is on disk already. */
export function installUpdate(): null {
  if (ready) setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return null;
}
