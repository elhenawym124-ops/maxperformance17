import type { AuthUser, Bootstrap, PosSettings, Product, Shift } from '../../shared/contract';
import { call, messageOf } from '../lib/bridge';
import type { Selling } from '../lib/useSelling';
import type { Sync } from '../lib/useSync';
import { LabelsPage } from './LabelsPage';
import { ReportsPage } from './ReportsPage';
import { ReturnDialog, type Returned } from './ReturnDialog';
import { SettingsDialog } from './SettingsDialog';
import { ShiftDialog } from './ShiftDialog';
import { SyncDialog } from './SyncDialog';

export type CommonOpen = { name: 'shift' | 'settings' | 'sync' | 'reports' | 'labels' } | { name: 'return'; receipt?: string };
const NAMES = new Set(['shift', 'settings', 'sync', 'reports', 'labels', 'return']);
export const isCommon = (open: { name: string } | null): open is CommonOpen => open !== null && NAMES.has(open.name);

/** The dialogs a shop and a restaurant share. */
export function CommonDialogs({ open, boot, user, shift, selling, sync, products, categories = [], warnings, onExchange, onSettings, onShiftClosed, onClose }: {
  open: CommonOpen; boot: Bootstrap; user: AuthUser; shift: Shift; selling: Selling; sync: Sync; products: Map<string, Product>; categories?: { id: string; name: string }[];
  /** What is still unfinished, said before a shift is closed. */
  warnings: string[];
  /** Only where goods can be swapped on the spot. */
  onExchange?: (amount: number) => void;
  onSettings: (settings: PosSettings) => void; onShiftClosed: () => void; onClose: () => void;
}) {
  const canPrint = Boolean(selling.device.printerName);
  const company = boot.company.name;
  if (open.name === 'shift') {
    return <ShiftDialog shift={shift} company={company} canPrint={canPrint} warnings={warnings} onCashMoved={selling.openDrawer} onClosed={onShiftClosed} onClose={onClose} />;
  }
  if (open.name === 'settings') {
    return <SettingsDialog boot={boot} device={selling.device} categories={categories} onDevice={selling.setDevice} onSettings={onSettings} onClose={onClose} />;
  }
  if (open.name === 'sync') return <SyncDialog sync={sync} onClose={onClose} />;
  if (open.name === 'reports') return <ReportsPage company={company} registers={boot.registers} canPrint={canPrint} onClose={onClose} />;
  if (open.name === 'labels') return <LabelsPage products={products} device={selling.device} onDevice={selling.setDevice} onClose={onClose} />;

  const done = ({ amount, method, exchange, slip }: Returned) => {
    onClose();
    selling.setLastReceipt(null);
    if (exchange) onExchange?.(amount);
    else {
      selling.setNotice('');
      if (method === 'CASH') selling.openDrawer();
    }
    if (canPrint) call(window.cashier.printReturn(slip)).catch((err) => selling.setNotice(messageOf(err)));
  };
  return <ReturnDialog initial={'receipt' in open ? open.receipt : undefined} company={company} cashier={user.name} canExchange={Boolean(onExchange)} onDone={done} onClose={onClose} />;
}
