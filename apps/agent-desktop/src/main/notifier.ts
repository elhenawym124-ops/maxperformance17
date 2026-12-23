import { Notification } from 'electron';
import { settings } from './store';
import { focusMainWindow, sendToRenderer } from './window';
import { IPC_EVENTS } from '../shared/contract';
import type { NotifyPayload } from '../shared/bridge';

/**
 * Native toast. Clicking it brings the window forward and hands the payload back to the
 * renderer so it can open the right agent/session.
 */
export function notify(payload: NotifyPayload): boolean {
  if (!settings.get().notificationsEnabled || !Notification.isSupported()) return false;
  try {
    const toast = new Notification({ title: payload.title, body: payload.body, silent: false });
    toast.on('click', () => {
      focusMainWindow();
      sendToRenderer(IPC_EVENTS.NOTIFICATION_CLICKED, payload.clickPayload || {});
    });
    toast.show();
    return true;
  } catch (err) {
    console.warn('[Notify] could not show toast:', (err as Error).message);
    return false;
  }
}
