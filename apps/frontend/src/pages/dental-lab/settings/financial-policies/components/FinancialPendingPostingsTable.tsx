import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Building2, CheckCircle2, Clock, XCircle } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fmtMoney } from '../../../shared';
import type { FinancialPostingItem } from '../types';

const SOURCE_LABELS: Record<string, string> = {
  CASE_INVOICE: 'تحصيل فاتورة',
  SUPPLIER_PAYMENT: 'سداد مورد',
  TECHNICIAN_PAYOUT: 'أجر فني',
  CASE_BOM_CONSUMPTION: 'خامات حالة',
  OUTSOURCE_EXPENSE: 'تشغيل خارجي',
  CAPITAL_DEPOSIT: 'إيداع رأس مال',
  EXPENSE: 'مصروف',
};

interface FinancialPendingPostingsTableProps {
  pendingPostings: FinancialPostingItem[];
  actionBusyId: string | null;
  onConfirm: (posting: FinancialPostingItem) => void;
  onVoid: (posting: FinancialPostingItem) => void;
}

export function FinancialPendingPostingsTable({
  pendingPostings,
  actionBusyId,
  onConfirm,
  onVoid,
}: FinancialPendingPostingsTableProps) {
  const [toVoid, setToVoid] = useState<FinancialPostingItem | null>(null);

  return (
    <div className="@container rounded-xl border border-border/60 bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="size-4 text-warning" />
          <h3 className="text-sm font-semibold">الحركات المالية المعلقة بانتظار التأكيد (Pending Postings)</h3>
        </div>
        <Badge variant="outline" className="tabular-nums font-mono text-xs">
          {pendingPostings.length} حركة معلقة
        </Badge>
      </div>

      {pendingPostings.length === 0 ? (
        <p className="text-xs text-muted-foreground py-4 text-center">
          لا توجد حركات مالية معلقة بانتظار الاعتماد حالياً
        </p>
      ) : (
        <div className="border border-border/40 rounded-lg overflow-x-auto">
          <table className="block @2xl:table w-full text-xs text-start">
            <thead className="hidden @2xl:table-header-group bg-muted/30 text-muted-foreground border-b border-border/30">
              <tr>
                <th className="p-2.5 text-start">التاريخ</th>
                <th className="p-2.5 text-start">نوع الحركة</th>
                <th className="p-2.5 text-start">الجهة / الطرف</th>
                <th className="p-2.5 text-start">الاتجاه</th>
                <th className="p-2.5 text-start">المبلغ</th>
                <th className="p-2.5 text-start">البيان</th>
                <th className="p-2.5 text-center">الإجراء</th>
              </tr>
            </thead>
            <tbody className="block @2xl:table-row-group divide-y divide-border/20">
              {pendingPostings.map((p) => (
                <tr key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3 @2xl:table-row @2xl:p-0 hover:bg-muted/10">
                  <td className="@2xl:p-2.5 tabular-nums whitespace-nowrap">
                    {new Date(p.createdAt).toLocaleDateString('ar-EG')}
                  </td>
                  <td className="@2xl:p-2.5">
                    <Badge variant="outline" className="text-[10px] whitespace-nowrap">
                      {SOURCE_LABELS[p.sourceType] || p.sourceType}
                    </Badge>
                  </td>
                  <td className="@2xl:p-2.5 font-medium">{p.partyName || '…'}</td>
                  <td className="@2xl:p-2.5">
                    {p.direction === 'IN' ? (
                      <span className="text-success inline-flex items-center gap-1 font-bold">
                        <ArrowDownLeft className="size-3" /> وارد
                      </span>
                    ) : (
                      <span className="text-destructive inline-flex items-center gap-1 font-bold">
                        <ArrowUpRight className="size-3" /> منصرف
                      </span>
                    )}
                  </td>
                  <td className="@2xl:p-2.5 font-bold tabular-nums whitespace-nowrap">
                    {fmtMoney(Number(p.amount))} ج.م
                  </td>
                  <td className="w-full @2xl:w-auto @2xl:p-2.5 text-muted-foreground" title={p.notes || undefined}>
                    {p.reference || p.notes || '…'}
                    {p.treasuryAccount && (
                      <span className="mt-0.5 flex items-center gap-1 text-foreground">
                        <Building2 className="size-3 shrink-0" /> {p.treasuryAccount.name}
                      </span>
                    )}
                  </td>
                  <td className="w-full @2xl:w-auto @2xl:p-2.5">
                    <div className="flex items-center @2xl:justify-center gap-1.5">
                      <Button
                        size="sm"
                        variant="default"
                        className="h-7 text-[11px] px-2.5 bg-success hover:bg-success gap-1"
                        disabled={actionBusyId !== null}
                        onClick={() => onConfirm(p)}
                      >
                        <CheckCircle2 className="size-3" /> تأكيد الترحيل
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-[11px] px-2 text-destructive hover:text-destructive hover:bg-destructive/10"
                        disabled={actionBusyId !== null}
                        onClick={() => setToVoid(p)}
                      >
                        <XCircle className="size-3" /> إلغاء
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {toVoid && (
        <AlertDialog open onOpenChange={(open) => !open && setToVoid(null)}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader className="place-items-start text-start sm:group-data-[size=default]/alert-dialog-content:text-start">
              <AlertDialogTitle>إلغاء ترحيل {fmtMoney(Number(toVoid.amount))} ج.م؟</AlertDialogTitle>
              <AlertDialogDescription>
                {[toVoid.reference || toVoid.notes, toVoid.partyName].filter(Boolean).join(' - ')}
                {toVoid.sourceType === 'CASE_INVOICE' && (
                  <span className="block">المبلغ لن يدخل الخزينة، والفاتورة تظل مسددة.</span>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>رجوع</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  onVoid(toVoid);
                  setToVoid(null);
                }}
              >
                إلغاء الترحيل
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
