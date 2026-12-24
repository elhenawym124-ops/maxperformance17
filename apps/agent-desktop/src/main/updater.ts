import { app } from 'electron';
import { autoUpdater } from 'electron-updater';
import { sendToRenderer } from './window';
import { bus } from './bus';
import { notify } from './notifier';
import { IPC_EVENTS, UpdateStatusPayload } from '../shared/contract';

// Dedicated feed: the root /download/ manifest belongs to MaxP Workspace.
const FEED_URL = 'https://maxp.online/download/agent-studio/';
const FIRST_CHECK_DELAY_MS = 5_000;
// Closing the window only hides it, so one check at launch would leave a running app outdated for weeks.
const RECHECK_INTERVAL_MS = 60 * 60_000;

/** Downloaded and waiting for a restart. */
let readyVersion = '';

function publish(payload: UpdateStatusPayload): void {
  sendToRenderer(IPC_EVENTS.UPDATE_STATUS, payload);
}

export function initAutoUpdater(): void {
  try {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.setFeedURL({ provider: 'generic', url: FEED_URL });

    autoUpdater.on('checking-for-update', () => publish({ stage: 'checking' }));
    autoUpdater.on('update-available', (info) => publish({ stage: 'available', version: info.version }));
    autoUpdater.on('update-not-available', () => publish({ stage: 'up-to-date', version: app.getVersion() }));
    autoUpdater.on('download-progress', (progress) =>
      publish({ stage: 'downloading', percent: Math.round(progress.percent) }),
    );
    autoUpdater.on('update-downloaded', (info) => {
      publish({ stage: 'downloaded', version: info.version });
      if (info.version === readyVersion) return;
      readyVersion = info.version;
      notify({
        title: `الإصدار ${info.version} جاهز للتثبيت`,
        body: 'اضغط لفتح الإعدادات وإعادة التشغيل.',
        clickPayload: { open: 'updates' },
      });
    });
    autoUpdater.on('error', (err) => {
      console.warn('[Updater]', err?.message);
      publish({ stage: 'error', message: 'تعذر التحقق من التحديثات' });
    });

    const check = () => {
      if (app.isPackaged) autoUpdater.checkForUpdates().then((found) => found?.downloadPromise).catch(() => {});
    };
    setTimeout(check, FIRST_CHECK_DELAY_MS);
    // Once one is ready, checking again could only replace the install button with an error.
    setInterval(() => {
      if (!readyVersion) check();
    }, RECHECK_INTERVAL_MS);
    // Asked for from the tray, where the toast is the only answer: announce it again.
    bus.on('check-updates', () => {
      readyVersion = '';
      check();
    });
  } catch (err) {
    console.warn('[Updater] failed to initialise:', (err as Error).message);
  }
}

export async function checkForUpdates(): Promise<{ updateInfo: unknown }> {
  const result = await autoUpdater.checkForUpdates();
  return { updateInfo: result?.updateInfo ?? null };
}

export function quitAndInstall(): void {
  autoUpdater.quitAndInstall();
}
