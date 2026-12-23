import { app } from 'electron';
import { autoUpdater } from 'electron-updater';
import { sendToRenderer } from './window';
import { bus } from './bus';
import { IPC_EVENTS, UpdateStatusPayload } from '../shared/contract';

// Dedicated feed: the root /download/ manifest belongs to MaxP Workspace.
const FEED_URL = 'https://maxp.online/download/agent-studio/';
const FIRST_CHECK_DELAY_MS = 5_000;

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
    autoUpdater.on('update-downloaded', (info) => publish({ stage: 'downloaded', version: info.version }));
    autoUpdater.on('error', (err) => publish({ stage: 'error', message: err?.message || 'تعذر التحقق من التحديثات' }));

    const check = () => {
      if (app.isPackaged) autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    };
    setTimeout(check, FIRST_CHECK_DELAY_MS);
    bus.on('check-updates', check);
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
