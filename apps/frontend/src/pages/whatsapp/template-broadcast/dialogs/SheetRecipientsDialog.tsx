import React from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cleanPhone, guessColumns } from '@/utils/contactSheet';

export interface SheetContact {
  phone: string;
  name: string;
}

interface SheetRecipientsDialogProps {
  rows: string[][];
  existing: string[];
  onClose: () => void;
  onConfirm: (contacts: SheetContact[]) => void;
}

const WRONG_SHOWN = 20;

export const SheetRecipientsDialog: React.FC<SheetRecipientsDialogProps> = ({ rows, existing, onClose, onConfirm }) => {
  const guess = React.useMemo(() => guessColumns(rows), [rows]);
  const [phoneColumn, setPhoneColumn] = React.useState(guess.phone);
  const [nameColumn, setNameColumn] = React.useState(guess.name);

  const columns = React.useMemo(() => {
    const width = Math.max(0, ...rows.slice(0, 200).map((row) => row.length));
    return Array.from({ length: width }, (_, i) => ({
      value: String(i),
      label: (guess.header >= 0 && rows[guess.header]?.[i]) || `عمود ${i + 1}`,
    }));
  }, [rows, guess.header]);

  const { contacts, wrong, repeated } = React.useMemo(() => {
    const seen = new Set(existing.map((phone) => cleanPhone(phone) ?? phone));
    const contacts: SheetContact[] = [];
    const wrong: SheetContact[] = [];
    let repeated = 0;
    for (const row of rows.slice(guess.header + 1)) {
      const name = nameColumn >= 0 ? row[nameColumn] ?? '' : '';
      const written = row[phoneColumn] ?? '';
      const phone = cleanPhone(written);
      if (!phone) {
        if (name || written) wrong.push({ phone: written, name });
      } else if (seen.has(phone)) {
        repeated += 1;
      } else {
        seen.add(phone);
        contacts.push({ phone, name });
      }
    }
    return { contacts, wrong, repeated };
  }, [rows, existing, guess.header, phoneColumn, nameColumn]);

  const counts = [
    { label: 'سليم', value: contacts.length, tone: 'text-success' },
    { label: 'غلط', value: wrong.length, tone: wrong.length ? 'text-destructive' : 'text-muted-foreground' },
    { label: 'مكرر', value: repeated, tone: 'text-muted-foreground' },
  ];

  return (
    <Dialog open onOpenChange={(open: boolean) => !open && onClose()}>
      <DialogContent closeLabel="إغلاق" className="rounded-2xl bg-card dark:bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">رفع شيت</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">عمود الرقم</Label>
              <Select value={phoneColumn >= 0 ? String(phoneColumn) : ''} onValueChange={(v: string | null) => setPhoneColumn(Number(v ?? -1))}>
                <SelectTrigger className="h-9 min-w-0 rounded-lg text-xs" aria-label="عمود الرقم">
                  <SelectValue placeholder="اختر العمود" />
                </SelectTrigger>
                <SelectContent>
                  {columns.map((column) => (
                    <SelectItem key={column.value} value={column.value} className="text-xs">{column.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">عمود الاسم</Label>
              <Select value={String(nameColumn)} onValueChange={(v: string | null) => setNameColumn(Number(v ?? -1))}>
                <SelectTrigger className="h-9 min-w-0 rounded-lg text-xs" aria-label="عمود الاسم">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="-1" className="text-xs">بدون اسم</SelectItem>
                  {columns.map((column) => (
                    <SelectItem key={column.value} value={column.value} className="text-xs">{column.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <dl className="grid grid-cols-3 divide-x divide-border/70 border-y border-border/70 py-3 text-center">
            {counts.map((count) => (
              <div key={count.label}>
                <dd className={`font-mono text-lg font-semibold tabular-nums ${count.tone}`}>{count.value}</dd>
                <dt className="text-xs text-muted-foreground">{count.label}</dt>
              </div>
            ))}
          </dl>

          {wrong.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-destructive">أرقام مش هتتضاف</p>
              <ul className="max-h-36 divide-y divide-border/70 overflow-y-auto text-xs">
                {wrong.slice(0, WRONG_SHOWN).map((row, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="min-w-0 truncate text-muted-foreground">{row.name || '…'}</span>
                    <bdi className="min-w-0 truncate tabular-nums">{row.phone || 'فارغ'}</bdi>
                  </li>
                ))}
                {wrong.length > WRONG_SHOWN && (
                  <li className="py-1.5 text-muted-foreground tabular-nums">و {wrong.length - WRONG_SHOWN} غيرهم</li>
                )}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" className="rounded-lg text-xs" onClick={onClose}>إلغاء</Button>
          <Button size="sm" className="rounded-lg text-xs" disabled={contacts.length === 0} onClick={() => onConfirm(contacts)}>
            إضافة {contacts.length} مستلم
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
