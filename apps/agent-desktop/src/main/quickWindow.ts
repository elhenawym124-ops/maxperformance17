import { BrowserWindow, screen } from 'electron';
import { session } from './store';
import { focusMainWindow, isQuitting, loadInterface, lockDown, sendToRenderer, windowLook } from './window';
import { IPC_EVENTS } from '../shared/contract';

const WIDTH = 640;
const HEIGHT = 480;

let quick: BrowserWindow | null = null;
let quickPinned = false;

/** Pins or unpins the Floating Companion HUD above other apps (Excel, Meta Ads, Amazon Seller). */
export function setQuickWindowPinned(pinned: boolean): boolean {
  quickPinned = Boolean(pinned);
  if (quick && !quick.isDestroyed()) {
    quick.setAlwaysOnTop(true, quickPinned ? 'screen-saver' : 'floating');
  }
  return quickPinned;
}

function show(windowRef: BrowserWindow): void {
  // On the screen being worked on, a little above its middle.
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  windowRef.setBounds({
    x: Math.round(workArea.x + (workArea.width - WIDTH) / 2),
    y: Math.round(workArea.y + (workArea.height - HEIGHT) * 0.35),
    width: WIDTH,
    height: HEIGHT,
  });
  windowRef.show();
  windowRef.focus();
}

/** The shortcut: asks an agent something over whatever is on screen, or puts the question away. */
export function toggleQuickWindow(): void {
  if (!session.isAuthenticated) {
    focusMainWindow();
    return;
  }
  if (quick) {
    if (quick.isVisible()) quick.webContents.send(IPC_EVENTS.QUICK_DISMISS);
    else show(quick);
    return;
  }

  const windowRef = new BrowserWindow({
    ...windowLook(),
    width: WIDTH,
    height: HEIGHT,
    minWidth: 440,
    minHeight: 360,
    frame: false,
    resizable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
  });
  quick = windowRef;
  quickPinned = false;
  lockDown(windowRef);
  windowRef.once('ready-to-show', () => show(windowRef));
  // Alt+F4 asks the page first: an agent may still be working in it.
  windowRef.on('close', (event) => {
    if (isQuitting()) return;
    event.preventDefault();
    windowRef.webContents.send(IPC_EVENTS.QUICK_DISMISS);
  });
  windowRef.on('closed', () => {
    quick = null;
  });
  void loadInterface(windowRef, 'quick');
}

/** Hidden while its agent works, gone otherwise: the next question starts clean and it holds no memory meanwhile. */
export function dismissQuickWindow(working: boolean): void {
  if (working) quick?.hide();
  else quick?.destroy();
}

/** Carries on in the main window, at the place the payload names. */
export function continueInMainWindow(payload: Record<string, unknown>): void {
  dismissQuickWindow(false);
  focusMainWindow();
  sendToRenderer(IPC_EVENTS.NOTIFICATION_CLICKED, payload);
}
