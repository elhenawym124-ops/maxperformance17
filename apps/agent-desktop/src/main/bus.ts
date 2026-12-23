import { EventEmitter } from 'events';

/** In-process signals between the tray, updater, IPC and the app lifecycle (no window involved). */
export const bus = new EventEmitter();
