import { Tray, Menu, nativeImage } from 'electron';
import path from 'path';
import { brandingCache } from './store';
import { focusMainWindow } from './window';
import { bus } from './bus';

let tray: Tray | null = null;
let waitingApprovals = 0;

function companyLabel(): string {
  const name = brandingCache.get()?.name;
  return name && name !== 'MaxP' ? `${name} · MaxP Agent Studio` : 'MaxP Agent Studio';
}

function trayTooltip(): string {
  const label = companyLabel();
  return waitingApprovals > 0 ? `(${waitingApprovals}) ينتظر موافقتك — ${label}` : label;
}

export function createTray(): void {
  if (tray) return;

  // Compiled to dist/main/main, three levels below the app root that holds assets/.
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '../../../assets/icon.ico')));
  tray.setToolTip(trayTooltip());
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'فتح الاستوديو', click: () => focusMainWindow() },
      { label: 'سؤال سريع', click: () => bus.emit('quick-ask') },
      { label: 'التحقق من التحديثات', click: () => bus.emit('check-updates') },
      { type: 'separator' },
      { label: 'إنهاء التطبيق', click: () => bus.emit('quit') },
    ]),
  );
  tray.on('click', () => focusMainWindow());
}

/** Windows trays carry no badge, so the count lives in the tooltip. */
export function setWaitingApprovals(count: number): void {
  waitingApprovals = count;
  if (tray) tray.setToolTip(trayTooltip());
}

export function refreshTrayLabel(): void {
  if (tray) tray.setToolTip(trayTooltip());
}
