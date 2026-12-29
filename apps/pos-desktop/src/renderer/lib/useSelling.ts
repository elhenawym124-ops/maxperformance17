import { useEffect, useState } from 'react';
import type { DeviceSettings, KitchenTicket, Receipt, SaleRequest, SaleResult, UnprintedTicket } from '../../shared/contract';
import { DEFAULT_DEVICE } from '../../shared/contract';
import { toCents } from '../../shared/money';
import { call, CashierError, messageOf } from './bridge';
import { useStored } from './useStored';

/** Goods brought back count as cash already in the drawer: swapped for goods of the same price, it stays shut. */
export function cashMoves({ payments, credit = 0, total, change }: Pick<Receipt, 'payments' | 'credit' | 'total' | 'change'>): boolean {
  const cash = payments.reduce((sum, payment) => sum + (payment.method === 'CASH' ? toCents(payment.amount) : 0), 0);
  return change > 0 || cash > Math.min(toCents(credit), toCents(total));
}

export type Sale = { request: SaleRequest; receipt: Receipt };
const SHIFT_GONE = new Set(['SHIFT_CLOSED', 'SHIFT_REQUIRED']);

/** Sending a sale, the one left in doubt, and what comes out of the printers. Shared by both modes. */
export function useSelling({ registerId, onSold, onRefused, onShiftGone }: {
  registerId: string;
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
  const [unprinted, setUnprinted] = useStored<UnprintedTicket[]>(`unprinted:${registerId}`, []);

  useEffect(() => {
    call(window.cashier.device()).then(setDevice, () => {});
    call(window.cashier.pendingSale()).then(setPending, () => {});
  }, []);

  const complain = (err: unknown) => setNotice(messageOf(err));
  const print = (receipt: Receipt) => call(window.cashier.printReceipt(receipt)).catch(complain);
  const printTicket = (ticket: KitchenTicket) => call(window.cashier.printTicket(ticket))
    .then((left) => left && setUnprinted((current) => [...current, left]), complain);
  /** The kitchen has not seen these, so they stay on screen until they come out or are let go. */
  const retryTickets = () => {
    setUnprinted([]);
    for (const { ticket } of unprinted) void printTicket(ticket);
  };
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
      if (cashMoves(receipt)) openDrawer();
      if (device.autoPrint && device.printerName) void print(receipt);
      if (result.kitchenTicket) void printTicket(result.kitchenTicket);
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
    unprinted, retryTickets, dropTickets: () => setUnprinted([]),
  };
}

export type Selling = ReturnType<typeof useSelling>;
