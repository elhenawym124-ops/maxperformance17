import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  ipcMain,
  safeStorage,
  session,
  dialog,
} from 'electron';
import path from 'path';
import fs from 'fs';
import axios from 'axios';
import { autoUpdater } from 'electron-updater';
import {
  IPC_CHANNELS,
  ApiRequest,
  ApiResult,
  AuthState,
  LoginInput,
  LoginResult,
  SessionUser,
  UpdateStatus,
} from '../shared/types';
import { isAllowedApiRequest } from './security';

const APP_NAME = 'MaxP Education Ops';
const APP_ID = 'online.maxp.educationops';
const DEFAULT_SERVER = 'https://maxp.online';
const UPDATE_FEED = 'https://maxp.online/download/education-ops/';
const WINDOW_BG = '#f4f6f5';

class SimpleStore {
  private file = '';
  private data: Record<string, any> = {};

  init() {
    try {
      this.file = path.join(app.getPath('userData'), 'education-ops-config.json');
      if (fs.existsSync(this.file)) {
        this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      }
    } catch {}
  }

  get(key: string, defaultValue: any = null): any {
    return this.data[key] !== undefined ? this.data[key] : defaultValue;
  }

  set(key: string, value: any): void {
    this.data[key] = value;
    this.flush();
  }

  delete(key: string): void {
    delete this.data[key];
    this.flush();
  }

  private flush(): void {
    try {
      if (!this.file) this.file = path.join(app.getPath('userData'), 'education-ops-config.json');
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch {}
  }
}

const store = new SimpleStore();
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

function assetPath(name: string): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar', 'assets', name)
    : path.join(__dirname, '../../../assets', name);
}

// ── Auth token storage (DPAPI through safeStorage) ──────────────────
function saveAuthToken(token: string): void {
  try {
    if (safeStorage.isEncryptionAvailable()) {
      store.set('authTokenEnc', safeStorage.encryptString(token).toString('base64'));
      store.delete('authToken');
      return;
    }
  } catch {}
  store.set('authToken', token);
}

function loadAuthToken(): string | null {
  try {
    const encrypted = store.get('authTokenEnc') as string | undefined;
    if (encrypted && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
    }
    return (store.get('authToken') as string | undefined) || null;
  } catch {
    return null;
  }
}

function clearAuthToken(): void {
  store.delete('authTokenEnc');
  store.delete('authToken');
  store.delete('currentUser');
}

function normalizeServerUrl(value?: string): string | null {
  const raw = String(value || DEFAULT_SERVER).trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[A-Za-z0-9.\-]+(:\d+)?$/i.test(raw)) return null;
  return raw;
}

// ── Single instance ─────────────────────────────────────────────────
app.setName(APP_NAME);
app.setAppUserModelId(APP_ID);

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// ── Window ──────────────────────────────────────────────────────────
function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1080,
    minHeight: 680,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: WINDOW_BG,
    show: false,
    icon: assetPath('icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });

  const distIndex = path.resolve(__dirname, '../../renderer/index.html');

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    console.error(`[EducationOps] Failed to load UI: ${code} - ${description}`);
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.loadFile(distIndex).catch((err) => {
    console.error('[EducationOps] Could not load renderer:', err?.message || err);
  });

  createTray();
}

function createTray(): void {
  if (tray) return;
  try {
    const icon = nativeImage.createFromPath(assetPath('icon.ico'));
    tray = new Tray(icon.isEmpty() ? nativeImage.createFromPath(assetPath('icon.png')) : icon);
    tray.setToolTip(`${APP_NAME} — متصل بمنصة MaxP`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: 'فتح تطبيق الأوبريشن',
          click: () => {
            mainWindow?.show();
            mainWindow?.focus();
          },
        },
        {
          label: 'التحقق من التحديثات',
          click: () => {
            autoUpdater.checkForUpdatesAndNotify().catch(() => {});
          },
        },
        { type: 'separator' },
        {
          label: 'إغلاق نهائي',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ])
    );
    tray.on('click', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide();
      else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch (err: any) {
    console.warn('[EducationOps] Tray unavailable:', err?.message || err);
  }
}

// ── IPC: window controls ───────────────────────────────────────────
ipcMain.handle(IPC_CHANNELS.WINDOW_MINIMIZE, () => {
  mainWindow?.minimize();
  return true;
});

ipcMain.handle(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE, () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.handle(IPC_CHANNELS.WINDOW_CLOSE, () => {
  mainWindow?.hide();
  return true;
});

ipcMain.handle(IPC_CHANNELS.WINDOW_IS_MAXIMIZED, () => mainWindow?.isMaximized() || false);
ipcMain.handle(IPC_CHANNELS.APP_VERSION, () => app.getVersion());

// Save a UTF-8 text/CSV report to a user-chosen path (native save dialog lives in main only).
ipcMain.handle(IPC_CHANNELS.SAVE_CSV, async (_event, payload: { filename?: string; content?: string }) => {
  try {
    const content = typeof payload?.content === 'string' ? payload.content : '';
    if (!content || content.length > 5_000_000) return { success: false, error: 'محتوى الملف غير صالح' };
    const safeName =
      String(payload?.filename || 'education-ops-report.csv')
        .replace(/[\\/:*?"<>|]/g, '-')
        .slice(0, 100) || 'education-ops-report.csv';
    const options = {
      title: 'حفظ التقرير',
      defaultPath: path.join(app.getPath('documents'), safeName),
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    };
    const picked = mainWindow
      ? await dialog.showSaveDialog(mainWindow, options)
      : await dialog.showSaveDialog(options);
    if (picked.canceled || !picked.filePath) return { success: true, canceled: true };
    fs.writeFileSync(picked.filePath, content, 'utf8');
    return { success: true, path: picked.filePath };
  } catch (err: any) {
    return { success: false, error: err?.message || 'تعذر حفظ الملف' };
  }
});

// Render the current window (the daily report print view) to PDF and save it to a user-chosen path.
ipcMain.handle(IPC_CHANNELS.SAVE_PDF, async (event, payload: { filename?: string }) => {
  try {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return { success: false, error: 'النافذة غير متاحة' };
    let safeName =
      String(payload?.filename || 'education-ops-report.pdf')
        .replace(/[\\/:*?"<>|]/g, '-')
        .trim()
        .slice(0, 100) || 'education-ops-report.pdf';
    if (!/\.pdf$/i.test(safeName)) safeName += '.pdf';
    const picked = await dialog.showSaveDialog(win, {
      title: 'حفظ التقرير PDF',
      defaultPath: path.join(app.getPath('documents'), safeName),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (picked.canceled || !picked.filePath) return { success: true, canceled: true };
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
    });
    if (!pdf || pdf.length === 0) return { success: false, error: 'تعذر إنشاء ملف PDF' };
    fs.writeFileSync(picked.filePath, pdf);
    return { success: true, path: picked.filePath };
  } catch (err: any) {
    return { success: false, error: err?.message || 'تعذر حفظ ملف PDF' };
  }
});

// ── IPC: auth ──────────────────────────────────────────────────────
ipcMain.handle(IPC_CHANNELS.LOGIN, async (_event, input: LoginInput): Promise<LoginResult> => {
  try {
    const email = String(input?.email || '').trim();
    const password = String(input?.password || '');
    if (!email || !password) {
      return { success: false, error: 'البريد الإلكتروني وكلمة المرور مطلوبان' };
    }
    const server = normalizeServerUrl(input?.serverUrl);
    if (!server) return { success: false, error: 'عنوان السيرفر غير صالح' };

    const res = await axios.post(
      `${server}/api/v1/auth/login`,
      { email, password },
      {
        timeout: 20000,
        validateStatus: () => true,
        headers: {
          'Content-Type': 'application/json',
          // The platform issues long-lived desktop sessions for this client marker.
          'X-Client': 'maxp-desktop-monitor',
          'X-Client-App': 'maxp-education-ops',
        },
      }
    );

    const payload = res.data || {};
    const data = payload.data || payload;
    if (res.status < 200 || res.status >= 300 || !data?.token || !data?.user) {
      return { success: false, error: payload.error || payload.message || 'بيانات الدخول غير صحيحة' };
    }

    const rawUser = data.user;
    const company = rawUser.company || {};
    const user: SessionUser = {
      id: String(rawUser.id || ''),
      email: rawUser.email || email,
      firstName: rawUser.firstName || null,
      lastName: rawUser.lastName || null,
      role: rawUser.role || 'USER',
      companyId: rawUser.companyId || company.id || '',
      permissions: Array.isArray(rawUser.permissions) ? rawUser.permissions.map(String) : [],
      company: {
        id: String(company.id || rawUser.companyId || ''),
        name: company.name || 'شركة',
        slug: company.slug || null,
        currency: company.currency || 'EGP',
        logo: company.logo || null,
        activeApps: Array.isArray(company.activeApps) ? company.activeApps.map(String) : [],
        installedAppSlugs: Array.isArray(company.installedAppSlugs)
          ? company.installedAppSlugs.map(String)
          : [],
        installedApps: Array.isArray(company.installedApps)
          ? company.installedApps
              .map((a: any) => ({
                slug: String(a?.slug || a?.app?.slug || ''),
                status: a?.status || null,
                isExpired: Boolean(a?.isExpired),
              }))
              .filter((a: { slug: string }) => Boolean(a.slug))
          : [],
      },
    };

    saveAuthToken(data.token);
    store.set('currentUser', user);
    store.set('serverUrl', server);
    return { success: true, user };
  } catch (err: any) {
    const error =
      err?.code === 'ECONNABORTED'
        ? 'انتهت مهلة الاتصال بالسيرفر'
        : err?.response?.data?.message || 'تعذر الاتصال بسيرفر MaxP';
    return { success: false, error };
  }
});

ipcMain.handle(IPC_CHANNELS.LOGOUT, () => {
  clearAuthToken();
  return true;
});

ipcMain.handle(IPC_CHANNELS.GET_AUTH_STATE, (): AuthState => {
  const token = loadAuthToken();
  const user = store.get('currentUser', null) as SessionUser | null;
  return {
    isLoggedIn: Boolean(token && user),
    user,
    serverUrl: store.get('serverUrl', DEFAULT_SERVER),
  };
});

// ── IPC: education API proxy (allowlisted paths only) ───────────────
ipcMain.handle(IPC_CHANNELS.API_REQUEST, async (_event, req: ApiRequest): Promise<ApiResult> => {
  if (!req || !isAllowedApiRequest(req.method, req.path)) {
    return { ok: false, status: 400, error: 'مسار غير مسموح' };
  }
  const token = loadAuthToken();
  const user = store.get('currentUser', null) as SessionUser | null;
  if (!token || !user) return { ok: false, status: 401, error: 'انتهت الجلسة، سجّل الدخول مرة أخرى' };

  const server = normalizeServerUrl(store.get('serverUrl', DEFAULT_SERVER)) || DEFAULT_SERVER;
  const params: Record<string, any> = {};
  if (req.params && typeof req.params === 'object') {
    for (const [key, value] of Object.entries(req.params)) {
      if (value !== undefined && value !== null && value !== '') params[key] = value;
    }
  }

  try {
    const res = await axios.request({
      method: req.method,
      url: `${server}${req.path}`,
      params,
      data: req.method === 'GET' ? undefined : req.body ?? {},
      timeout: 30000,
      validateStatus: () => true,
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Company-Id': user.companyId || user.company?.id,
        'Content-Type': 'application/json',
        'X-Client': 'maxp-desktop-monitor',
        'X-Client-App': 'maxp-education-ops',
      },
    });

    if (res.status >= 200 && res.status < 300) {
      return { ok: true, status: res.status, body: res.data };
    }
    const error = res.data?.error || res.data?.message || `فشل الطلب (${res.status})`;
    return { ok: false, status: res.status, error: String(error) };
  } catch (err: any) {
    const error =
      err?.code === 'ECONNABORTED' ? 'انتهت مهلة الاتصال بالسيرفر' : 'تعذر الاتصال بسيرفر MaxP';
    return { ok: false, status: 0, error };
  }
});

// ── Auto updater ───────────────────────────────────────────────────
function pushUpdateStatus(status: UpdateStatus): void {
  mainWindow?.webContents.send('update:status', status);
}

function initAutoUpdater(): void {
  try {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowDowngrade = false;
    autoUpdater.setFeedURL({ provider: 'generic', url: UPDATE_FEED });

    autoUpdater.on('checking-for-update', () => pushUpdateStatus({ stage: 'checking' }));
    autoUpdater.on('update-available', (info) => pushUpdateStatus({ stage: 'available', version: info.version }));
    autoUpdater.on('download-progress', (progress) =>
      pushUpdateStatus({ stage: 'downloading', percent: Math.round(progress.percent) })
    );
    autoUpdater.on('update-not-available', () =>
      pushUpdateStatus({ stage: 'up-to-date', version: app.getVersion() })
    );
    autoUpdater.on('error', (err) =>
      pushUpdateStatus({ stage: 'error', message: err?.message || 'تعذر التحقق من التحديثات' })
    );
    autoUpdater.on('update-downloaded', (info) =>
      pushUpdateStatus({ stage: 'downloaded', version: info.version })
    );

    setTimeout(() => {
      if (app.isPackaged) autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    }, 6000);
  } catch (err: any) {
    console.warn('[EducationOps] Updater unavailable:', err?.message || err);
  }
}

ipcMain.handle(IPC_CHANNELS.CHECK_FOR_UPDATES, async () => {
  try {
    const res = await autoUpdater.checkForUpdates();
    return { success: true, version: res?.updateInfo?.version };
  } catch (err: any) {
    return { success: false, error: err?.message || 'تعذر التحقق من التحديثات' };
  }
});

ipcMain.handle(IPC_CHANNELS.QUIT_AND_INSTALL, () => {
  isQuitting = true;
  autoUpdater.quitAndInstall();
});

// ── Lifecycle ──────────────────────────────────────────────────────
app.whenReady().then(() => {
  store.init();
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  createWindow();
  initAutoUpdater();
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
  else mainWindow?.show();
});
