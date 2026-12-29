import { app, BrowserWindow, ipcMain, Menu } from 'electron';
import path from 'path';
import { CHANNEL, SIGNED_OUT, STATUS, UPDATE } from '../shared/contract';
import type { AuthState, CashierApi, DeviceSettings, Receipt, Result, ReturnSlip, Shift } from '../shared/contract';
import { receiptHtml, returnHtml, shiftHtml } from '../shared/receipt';
import * as api from './api';
import * as desk from './desk';
import { setReachableHandler, setSignedOutHandler, toApiError } from './http';
import { listPrinters, openDrawer, print, printLabels, printTicket } from './printer';
import { initUpdater, installUpdate, readyVersion } from './updater';
import { device, initStore, pendingSale, session } from './store';

app.setName('MaxP Cashier');
app.setAppUserModelId('online.maxp.cashier');

const SYNC_MS = 7_000;
let mainWindow: BrowserWindow | null = null;

type Handlers = {
  [K in Exclude<keyof CashierApi, 'onSignedOut' | 'onStatus' | 'onUpdate'>]: (
    ...args: Parameters<CashierApi[K]>
  ) => Awaited<ReturnType<CashierApi[K]>> extends Result<infer T> ? T | Promise<T> : never;
};

const handlers: Handlers = {
  version: () => app.getVersion(),
  authState: (): AuthState => ({
    isLoggedIn: Boolean(session.token && session.user), user: session.user, serverUrl: session.serverUrl,
  }),
  login: api.login,
  logout: desk.logout,
  companies: api.companies,
  switchCompany: api.switchCompany,
  device: () => device.get(),
  saveDevice: (patch: Partial<DeviceSettings>) => device.set(patch),
  printers: () => (mainWindow ? listPrinters(mainWindow) : []),
  bootstrap: desk.bootstrap,
  catalog: desk.catalog,
  createRegister: api.createRegister,
  saveSettings: api.saveSettings,
  tabs: desk.tabs,
  saveTab: desk.saveTab,
  voidLine: desk.voidLine,
  currentShift: desk.currentShift,
  openShift: desk.openShift,
  moveCash: desk.moveCash,
  closeShift: desk.closeShift,
  update: readyVersion,
  installUpdate,
  status: desk.status,
  syncNow: desk.syncNow,
  salesToReview: api.salesToReview,
  markReviewed: api.markReviewed,
  pendingSale: () => {
    const sale = pendingSale.get();
    return sale && sale.companyId === session.user?.companyId ? { request: sale.request, receipt: sale.receipt } : null;
  },
  sell: desk.sell,
  findSale: api.findSale,
  recentSales: api.recentSales,
  createReturn: desk.createReturn,
  report: api.report,
  printReturn: (slip: ReturnSlip) => print(returnHtml(slip, device.get().paperWidth)),
  printReceipt: (receipt: Receipt) => print(receiptHtml(receipt, device.get().paperWidth)),
  printTicket,
  printShift: (shift: Shift, company: string) => print(shiftHtml(shift, company, device.get().paperWidth)),
  printLabels,
  openDrawer,
};

function registerHandlers(): void {
  ipcMain.handle(CHANNEL, async (event, name: string, ...args: unknown[]): Promise<Result<unknown>> => {
    if (event.sender !== mainWindow?.webContents || !Object.hasOwn(handlers, name)) {
      return { ok: false, error: { message: 'طلب غير معروف', status: 400 } };
    }
    try {
      const run = handlers[name as keyof Handlers] as (...input: unknown[]) => unknown;
      return { ok: true, data: await run(...args) };
    } catch (err) {
      const { message, status, code, uncertain, details } = toApiError(err);
      if (!status) console.warn(`[${name}]`, (err as Error).message);
      return { ok: false, error: { message, status, code, uncertain, details } };
    }
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'MaxP Cashier',
    backgroundColor: '#f4f6f5',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
    },
  });
  const { webContents } = mainWindow;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (event) => event.preventDefault());
  webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize();
    mainWindow?.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  void mainWindow.loadFile(path.join(__dirname, '../../renderer/index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    // The default menu's shortcuts reload the page in the middle of a sale.
    Menu.setApplicationMenu(null);
    initStore();
    desk.initDesk((status) => mainWindow?.webContents.send(STATUS, status));
    setReachableHandler(desk.setReachable);
    setInterval(() => void desk.tick(), SYNC_MS);
    registerHandlers();
    setSignedOutHandler(() => mainWindow?.webContents.send(SIGNED_OUT));
    createWindow();
    initUpdater((version) => mainWindow?.webContents.send(UPDATE, version));
  });
}
