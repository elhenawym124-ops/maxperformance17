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
let announcedVersion = '';

function publish(payload: UpdateStatusPayload): void {
  sendToRenderer(IPC_EVENTS.UPDATE_STATUS, payload);
}

/** A check that found nothing newer must not take the install button away from the version that is ready. */
function settle(payload: UpdateStatusPayload): void {
  publish(readyVersion ? { stage: 'downloaded', version: readyVersion } : payload);
}

export function initAutoUpdater(): void {
  try {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.setFeedURL({ provider: 'generic', url: FEED_URL });

    autoUpdater.on('checking-for-update', () => settle({ stage: 'checking' }));
    autoUpdater.on('update-available', (info) => {
      // A failed download deletes the installer that was waiting, so it stops counting as ready here.
      if (info.version !== readyVersion) readyVersion = '';
      settle({ stage: 'available', version: info.version });
    });
    autoUpdater.on('update-not-available', () => settle({ stage: 'up-to-date', version: app.getVersion() }));
    autoUpdater.on('download-progress', (progress) =>
      publish({ stage: 'downloading', percent: Math.round(progress.percent) }),
    );
    autoUpdater.on('update-downloaded', (info) => {
      readyVersion = info.version;
      publish({ stage: 'downloaded', version: info.version });
      if (info.version === announcedVersion) return;
      announcedVersion = info.version;
      notify({
        title: `الإصدار ${info.version} جاهز للتثبيت`,
        body: 'اضغط لفتح الإعدادات وإعادة التشغيل.',
        clickPayload: { open: 'updates' },
      });
    });
    autoUpdater.on('error', (err) => {
      console.warn('[Updater]', err?.message);
      settle({ stage: 'error', message: 'تعذر التحقق من التحديثات' });
    });

    const check = () => {
      if (app.isPackaged) autoUpdater.checkForUpdates().then((found) => found?.downloadPromise).catch(() => {});
    };
    setTimeout(check, FIRST_CHECK_DELAY_MS);
    setInterval(check, RECHECK_INTERVAL_MS);
    // Asked for from the tray, where the toast is the only answer: announce it again.
    bus.on('check-updates', () => {
      announcedVersion = '';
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
