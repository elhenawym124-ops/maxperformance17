import { useEffect, useState } from 'react';
import type { DeviceSettings, KitchenTicket, Receipt, SaleRequest, SaleResult } from '../../shared/contract';
import { DEFAULT_DEVICE } from '../../shared/contract';
import { call, CashierError, messageOf } from './bridge';

export type Sale = { request: SaleRequest; receipt: Receipt };
const SHIFT_GONE = new Set(['SHIFT_CLOSED', 'SHIFT_REQUIRED']);

/** Sending a sale, the one left in doubt, and what comes out of the printers. Shared by both modes. */
export function useSelling({ onSold, onRefused, onShiftGone }: {
  onSold: (sale: Sale, result: SaleResult) => void;
  /** The server said no, for good. True when the page has dealt with it. */
  onRefused: (error: CashierError, sale: Sale) => boolean;
  onShiftGone: () => void;
}) {
  const [device, setDevice] = useState<DeviceSettings>(DEFAULT_DEVICE);
  const [pending, setPending] = useState<Sale | null>(null);
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastReceipt, setLastReceipt] = useState<Receipt | null>(null);

  useEffect(() => {
    call(window.cashier.device()).then(setDevice, () => {});
    call(window.cashier.pendingSale()).then(setPending, () => {});
  }, []);

  const complain = (err: unknown) => setNotice(messageOf(err));
  const print = (receipt: Receipt) => call(window.cashier.printReceipt(receipt)).catch(complain);
  const printTicket = (ticket: KitchenTicket) => call(window.cashier.printTicket(ticket)).catch(complain);
  const openDrawer = () => {
    if (device.openDrawer && device.printerName) call(window.cashier.openDrawer()).catch(complain);
  };

  const send = async (sale: Sale) => {
    setBusy(true);
    setPayError('');
    try {
      const result = await call(window.cashier.sell(sale.request, sale.receipt));
      const receipt = { ...sale.receipt, receiptNumber: result.receiptNumber, ...(result.orderNo && { orderNo: result.orderNo }) };
      setPending(null);
      setNotice('');
      setLastReceipt(receipt);
      onSold(sale, result);
      if (device.autoPrint && device.printerName) void print(receipt);
      if (result.kitchenTicket) void printTicket(result.kitchenTicket);
      // Goods swapped for goods of the same price: no money moves, the drawer stays shut.
      const cashMoves = receipt.credit
        ? receipt.change > 0 || (receipt.cashReceived ?? 0) > 0 : receipt.payments.some((payment) => payment.method === 'CASH');
      if (cashMoves) openDrawer();
    } catch (err) {
      const error = err as CashierError;
      setPayError(messageOf(err));
      if (error.uncertain) {
        setPending(sale);
        return;
      }
      setPending(null);
      if (SHIFT_GONE.has(error.code ?? '')) onShiftGone();
      else if (onRefused(error, sale) || pending) setNotice(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return {
    device, setDevice, pending, busy, payError, setPayError, notice, setNotice, lastReceipt, setLastReceipt, send, print, printTicket, openDrawer,
  };
}

export type Selling = ReturnType<typeof useSelling>;
