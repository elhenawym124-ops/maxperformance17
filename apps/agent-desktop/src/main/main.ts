import { app, BrowserWindow, globalShortcut } from 'electron';
import { initStore, session, settings } from './store';
import {
  createMainWindow,
  focusMainWindow,
  installMenu,
  markQuitting,
  registerToggleShortcut,
  sendToRenderer,
} from './window';
import { createTray } from './tray';
import { initAutoUpdater } from './updater';
import { abortAllStreams, registerIpcHandlers } from './ipc';
import { bus } from './bus';
import { client } from './api';
import { startApprovalWatcher, stopApprovalWatcher } from './watcher';
import { IPC_EVENTS } from '../shared/contract';

app.setName('MaxP Agent Studio');
app.setAppUserModelId('online.maxp.agent');

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => focusMainWindow());

  app.whenReady().then(() => {
    initStore();
    registerIpcHandlers();
    installMenu();
    createMainWindow();
    createTray();
    if (!registerToggleShortcut(settings.get().globalShortcut)) {
      console.warn('[Shortcuts] could not register the show/hide shortcut');
    }
    initAutoUpdater();

    if (session.isAuthenticated) startApprovalWatcher();
    client.onSessionExpired = () => {
      abortAllStreams();
      stopApprovalWatcher();
      sendToRenderer(IPC_EVENTS.AUTH_EXPIRED, {});
    };
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    else focusMainWindow();
  });

  // Any quit path (tray, system shutdown, updater) must get past the hide-on-close guard.
  app.on('before-quit', () => markQuitting());
}

bus.on('quit', () => app.quit());

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  abortAllStreams();
});
