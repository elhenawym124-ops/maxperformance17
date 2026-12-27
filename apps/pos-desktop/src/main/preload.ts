import { contextBridge, ipcRenderer } from 'electron';
import { CHANNEL, SIGNED_OUT, STATUS } from '../shared/contract';
import type { CashierApi, SyncStatus } from '../shared/contract';

const names: Exclude<keyof CashierApi, 'onSignedOut' | 'onStatus'>[] = [
  'version', 'authState', 'login', 'logout', 'companies', 'switchCompany', 'device', 'saveDevice', 'printers',
  'bootstrap', 'catalog', 'createRegister', 'saveSettings', 'currentShift', 'openShift', 'moveCash', 'closeShift',
  'tabs', 'saveTab', 'voidLine', 'pendingSale', 'sell', 'printReceipt', 'printTicket', 'printShift', 'openDrawer',
  'findSale', 'recentSales', 'createReturn', 'report', 'printReturn',
  'status', 'syncNow', 'salesToReview', 'markReviewed',
];

contextBridge.exposeInMainWorld('cashier', {
  ...Object.fromEntries(names.map((name) => [name, (...args: unknown[]) => ipcRenderer.invoke(CHANNEL, name, ...args)])),
  onSignedOut: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on(SIGNED_OUT, listener);
    return () => ipcRenderer.removeListener(SIGNED_OUT, listener);
  },
  onStatus: (callback: (status: SyncStatus) => void) => {
    const listener = (_event: unknown, status: SyncStatus) => callback(status);
    ipcRenderer.on(STATUS, listener);
    return () => ipcRenderer.removeListener(STATUS, listener);
  },
});
