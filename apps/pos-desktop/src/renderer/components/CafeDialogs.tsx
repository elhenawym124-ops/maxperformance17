import { useState, type FormEvent } from 'react';
import type { TabLine } from '../../shared/contract';
import { money } from '../../shared/money';
import type { Draft } from '../lib/order';
import { Button, Dialog, ErrorText, Field } from './ui';

export const Stepper = ({ label, value, max, min = 0, onChange }: { label: string; value: number; max: number; min?: number; onChange: (value: number) => void }) => (
  <div className="flex items-center gap-2">
    <Button variant="outline" className="size-10 px-0" aria-label={`نقص ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</Button>
    <span className="w-12 text-center font-mono text-sm" dir="ltr">{value} / {max}</span>
    <Button variant="outline" className="size-10 px-0" aria-label={`زود ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</Button>
  </div>
);

export function VoidDialog({ line, busy, error, onVoid, onClose }: {
  line: TabLine; busy: boolean; error: string; onVoid: (quantity: number, reason: string, ticketId: string) => void; onClose: () => void;
}) {
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState('');
  // The same on every try, so a lost answer cannot cancel twice.
  const [ticketId] = useState(() => crypto.randomUUID());
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onVoid(quantity, reason, ticketId);
  };
  return (
    <Dialog title={`إلغاء ${line.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorText>{error}</ErrorText>
        <Stepper label="الإلغاء" value={quantity} min={1} max={line.sentQty} onChange={setQuantity} />
        <Field label="السبب" required autoFocus maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />
        <Button type="submit" className="w-full" disabled={busy}>إلغاء من المطبخ</Button>
      </form>
    </Dialog>
  );
}

export function MoveDialog({ free, busy, error, onMove, onClose }: {
  free: string[]; busy: boolean; error: string; onMove: (table: string) => void; onClose: () => void;
}) {
  return (
    <Dialog title="نقل لطاولة" wide onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      {!free.length && <p className="text-sm text-muted-foreground">مفيش طاولات فاضية</p>}
      <div className="grid grid-cols-4 gap-2">
        {free.map((table) => <Button key={table} variant="outline" className="h-14" disabled={busy} onClick={() => onMove(table)}>{table}</Button>)}
      </div>
    </Dialog>
  );
}

export function SplitDialog({ lines, total, onPay, onClose }: {
  lines: TabLine[]; total: (picked: TabLine[]) => number; onPay: (picked: TabLine[]) => void; onClose: () => void;
}) {
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const picked = lines.flatMap((line) => (amounts[line.lineId] ? [{ ...line, qty: amounts[line.lineId] }] : []));
  return (
    <Dialog title="تقسيم الحساب" wide onClose={onClose}>
      <ul className="mb-4">
        {lines.map((line) => (
          <li key={line.lineId} className="flex items-center gap-3 border-b py-2 text-sm">
            <span className="min-w-0 flex-1">{line.name}</span>
            <span className="font-mono text-muted-foreground">{money(line.price)}</span>
            <Stepper label={line.name} value={amounts[line.lineId] ?? 0} max={line.qty}
              onChange={(value) => setAmounts({ ...amounts, [line.lineId]: value })} />
          </li>
        ))}
      </ul>
      <Button className="h-12 w-full" disabled={!picked.length} onClick={() => onPay(picked)}>
        دفع الجزء ده<span className="font-mono">{money(total(picked))}</span>
      </Button>
    </Dialog>
  );
}

export function CustomerDialog({ draft, onSave, onClose }: {
  draft: Draft; onSave: (customer: Pick<Draft, 'customerName' | 'customerPhone' | 'customerAddress'>) => void; onClose: () => void;
}) {
  const [name, setName] = useState(draft.customerName ?? '');
  const [phone, setPhone] = useState(draft.customerPhone ?? '');
  const [address, setAddress] = useState(draft.customerAddress ?? '');
  const delivery = draft.serviceType === 'DELIVERY';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave({ customerName: name.trim() || null, customerPhone: phone.trim() || null, customerAddress: address.trim() || null });
  };
  return (
    <Dialog title="العميل" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="الاسم" autoFocus maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        <Field label="الموبايل" dir="ltr" inputMode="tel" maxLength={30} required={delivery} className="font-mono" value={phone} onChange={(event) => setPhone(event.target.value)} />
        {delivery && <Field label="العنوان" required maxLength={300} value={address} onChange={(event) => setAddress(event.target.value)} />}
        <Button type="submit" className="w-full">حفظ</Button>
      </form>
    </Dialog>
  );
}
