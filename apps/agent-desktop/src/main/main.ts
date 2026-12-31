import { app, BrowserWindow, globalShortcut } from 'electron';
import { initStore, session, settings } from './store';
import {
  createMainWindow,
  focusMainWindow,
  installMenu,
  markQuitting,
  registerQuickShortcut,
} from './window';
import { createTray } from './tray';
import { initAutoUpdater } from './updater';
import { abortAllStreams, registerIpcHandlers } from './ipc';
import { bus } from './bus';
import { dismissQuickWindow, toggleQuickWindow } from './quickWindow';
import { startApprovalWatcher } from './watcher';
import { startRealtimeClient, stopRealtimeClient } from './realtime';
import { disposeLocalMcpPool } from './localMcp';
import { stopWorkspaceWatcher, syncWorkspaceWatcher } from './localWorkspaceWatcher';
import { closeAllBrowserProfiles, deleteOldProfiles } from './browserEngine';
import { initLog } from './log';

app.setName('MaxP Agent Studio');
app.setAppUserModelId('online.maxp.agent');

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  initLog();
  app.on('second-instance', () => focusMainWindow());

  app.whenReady().then(() => {
    initStore();
    registerIpcHandlers();
    installMenu();
    createMainWindow();
    createTray();
    if (!registerQuickShortcut(settings.get().globalShortcut)) {
      console.warn('[Shortcuts] could not register the quick question shortcut');
    }
    initAutoUpdater();
    void deleteOldProfiles();

    if (session.isAuthenticated) {
      startApprovalWatcher();
      startRealtimeClient();
      const s = settings.get();
      void syncWorkspaceWatcher(s.localWorkspacePath, s.folderWatchEnabled !== false);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    else focusMainWindow();
  });

  // Any quit path (tray, system shutdown, updater) must get past the hide-on-close guard.
  app.on('before-quit', () => markQuitting());
}

bus.on('quit', () => app.quit());
bus.on('quick-ask', toggleQuickWindow);
// A hidden question window would otherwise keep the app running after its main window closed for good.
bus.on('main-closed', () => dismissQuickWindow(false));

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopRealtimeClient();
  abortAllStreams();
  disposeLocalMcpPool();
  stopWorkspaceWatcher();
  closeAllBrowserProfiles();
});
