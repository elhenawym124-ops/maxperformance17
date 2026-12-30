import { app, type ClientRequest } from 'electron';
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
const STALL_LIMIT_MS = 60_000;

/** No way to the server: the computer is offline, or the name did not resolve. Not a fault of the app. */
const OFFLINE = /net::ERR_|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|timed? ?out/i;

/** Downloaded and waiting for a restart. */
let readyVersion = '';
let announcedVersion = '';
let stallTimer: NodeJS.Timeout | undefined;
const openRequests = new Set<ClientRequest>();

interface RequestMaker {
  createRequest(...args: unknown[]): ClientRequest;
}

function publish(payload: UpdateStatusPayload): void {
  sendToRenderer(IPC_EVENTS.UPDATE_STATUS, payload);
}

/** A check that found nothing newer must not take the install button away from the version that is ready. */
function settle(payload: UpdateStatusPayload): void {
  publish(readyVersion ? { stage: 'downloaded', version: readyVersion } : payload);
}

/**
 * The library's own time limit never fires on Electron's requests, and it answers every new check with the
 * one still running: a single unanswered request would block updates until a restart.
 * Each sign of progress starts the wait again.
 */
function watchForStall(waiting: boolean): void {
  clearInterval(stallTimer);
  stallTimer = waiting ? setInterval(failOpenRequests, STALL_LIMIT_MS) : undefined;
}

/** The library only stops waiting on an "error": aborting the request, or closing its connection, is not enough. */
function failOpenRequests(): void {
  for (const request of openRequests) {
    request.emit('error', new Error('The update server went silent'));
    request.abort();
  }
}

function trackRequests(): void {
  const { httpExecutor } = autoUpdater as unknown as { httpExecutor: RequestMaker };
  const createRequest = httpExecutor.createRequest.bind(httpExecutor);
  httpExecutor.createRequest = (...args) => {
    const request = createRequest(...args);
    const forget = () => openRequests.delete(request);
    openRequests.add(request);
    // Not "close": Electron sends that as soon as the request is sent, before any answer.
    request.on('response', (response) => {
      response.on('end', forget);
      // The library does not listen here when it asks for several parts at once, and a dropped connection then opens
      // an error window. The request reports the same failure, so the library still falls back to a full download.
      response.on('error', forget);
    });
    request.on('abort', forget);
    request.on('error', forget);
    return request;
  };
}

export function initAutoUpdater(): void {
  try {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.setFeedURL({ provider: 'generic', url: FEED_URL });
    // The library prints every failure as an error with its stack. A check made while offline is no error: the
    // 'error' handler below already notes it in one line.
    autoUpdater.logger = {
      info: (message?: unknown) => console.info(message),
      warn: (message?: unknown) => console.warn(message),
      error: (message?: unknown) => {
        if (!OFFLINE.test(String(message))) console.error(message);
      },
    };

    trackRequests();
    for (const event of ['checking-for-update', 'update-available', 'download-progress'] as const)
      autoUpdater.on(event, () => watchForStall(true));
    for (const event of ['update-not-available', 'update-downloaded', 'error'] as const)
      autoUpdater.on(event, () => watchForStall(false));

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
