import { app, BrowserWindow, globalShortcut } from 'electron';
import { initStore, session, settings } from './store';
import { createMainWindow, focusMainWindow, markQuitting, sendToRenderer, toggleMainWindow } from './window';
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
    createMainWindow();
    createTray();
    registerGlobalShortcut();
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

function registerGlobalShortcut(): void {
  try {
    const accelerator = settings.get().globalShortcut;
    globalShortcut.register(accelerator, () => toggleMainWindow());
  } catch (err) {
    console.warn('[Shortcuts] could not register the global shortcut:', (err as Error).message);
  }
}

bus.on('quit', () => app.quit());

// The user changed the hotkey in settings: swap the registered accelerator.
bus.on('shortcut-changed', () => {
  globalShortcut.unregisterAll();
  registerGlobalShortcut();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  abortAllStreams();
});
