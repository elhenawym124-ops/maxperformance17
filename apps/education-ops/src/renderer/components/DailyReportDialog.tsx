import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileDown, Printer, Receipt, X } from 'lucide-react';
import { apiRequest } from '../api';
import { dayRange, fmtDayLabel, fmtMoney, fmtNum, fmtTime, todayStr } from '../lib/format';
import { PAYMENT_METHODS } from '../lib/labels';
import { toast } from '../lib/toast';
import { Banner } from './Banner';
import { Empty } from './Empty';
import { Money } from './Money';
import { Spinner } from './Spinner';

type MethodTotal = { amount: number; count: number };

export function DailyReportDialog({
  companyName,
  userName,
  onClose,
}: {
  companyName?: string;
  userName?: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sessions, setSessions] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [dues, setDues] = useState<any>(null);
  const [promises, setPromises] = useState<any[]>([]);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const range = dayRange(todayStr());
      const [s, pay, sum, d, pr] = await Promise.all([
        apiRequest('GET', '/api/v1/education/sessions', range),
        apiRequest('GET', '/api/v1/education/finance/payments', { ...range, page: 1, limit: 100 }),
        apiRequest('GET', '/api/v1/education/finance/payments/summary'),
        apiRequest('GET', '/api/v1/education/finance/dues'),
        apiRequest('GET', '/api/v1/education/finance/promises', { status: 'OPEN' }),
      ]);
      if (!alive) return;
      if (s.ok) setSessions(Array.isArray(s.body?.data) ? s.body.data : []);
      if (pay.ok) setPayments(Array.isArray(pay.body?.data) ? pay.body.data : []);
      if (sum.ok) setSummary(sum.body?.data || null);
      if (d.ok) setDues(d.body?.data || null);
      if (pr.ok && Array.isArray(pr.body?.data)) setPromises(pr.body.data);
      if (!s.ok || !pay.ok) setError(s.error || pay.error || 'تعذر تجميع التقرير');
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const confirmed = sessions.filter((s) => ['CONFIRMED', 'COMPLETED'].includes(s.status)).length;
  const cancelled = sessions.filter((s) => ['CANCELLED', 'NO_SHOW'].includes(s.status)).length;
  const groupSessions = sessions.filter((s) => s.sessionType === 'GROUP');
  const presentTotal = groupSessions.reduce((sum, s) => sum + (Number(s.presentCount) || 0), 0);
  const absentTotal = groupSessions.reduce((sum, s) => sum + (Number(s.absentCount) || 0), 0);
  const paidToday = payments.filter((p) => String(p.status || '').toUpperCase() === 'COMPLETED');
  const collectedToday = paidToday.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const methodTotals = paidToday.reduce<Record<string, MethodTotal>>((acc, p) => {
    const method = String(p.method || 'OTHER').toUpperCase();
    acc[method] = acc[method] || { amount: 0, count: 0 };
    acc[method].amount += Number(p.amount) || 0;
    acc[method].count += 1;
    return acc;
  }, {});
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);
  const duePromises = promises.filter(
    (p) => String(p.status || 'OPEN') === 'OPEN' && new Date(p.promisedDate).getTime() <= endOfDay.getTime()
  );
  const promiseTotal = duePromises.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const dueOverdueAmount = Number(dues?.totals?.overdueAmount) || 0;
  const dueOverdueStudents = Number(dues?.totals?.overdueStudents) || 0;
  const groupRenewals = Array.isArray(dues?.groupRenewals) ? dues.groupRenewals : [];

  const exportCsv = async () => {
    const esc = (value: unknown) => {
      const s = String(value ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows: Array<Array<string | number>> = [
      ['تقرير إغلاق اليوم', companyName || ''],
      ['التاريخ', fmtDayLabel(new Date())],
      ['وقت الإصدار', fmtTime(new Date().toISOString())],
      [],
      ['القسم', 'البند', 'القيمة'],
      ['الحصص والحضور', 'حصص اليوم', sessions.length],
      ['الحصص والحضور', 'مؤكدة / مكتملة', confirmed],
      ['الحصص والحضور', 'ملغاة / لم يحضر', cancelled],
      ['الحصص والحضور', 'حضور المجموعات - حاضر', presentTotal],
      ['الحصص والحضور', 'حضور المجموعات - غائب', absentTotal],
      ['التحصيل', 'محصّل اليوم', collectedToday],
      ['التحصيل', 'عدد عمليات اليوم', paidToday.length],
      ['التحصيل', 'إجمالي المستحق', Number(summary?.outstanding?.amount ?? 0)],
      ['التحصيل', 'أقساط متأخرة', Number(summary?.overdueInstallments?.amount ?? 0)],
      ['التحصيل', 'متأخرات اشتراكات', dueOverdueAmount],
      ['المتابعات', 'وعود سداد مستحقة', duePromises.length],
      ['المتابعات', 'قيمة الوعود المستحقة', promiseTotal],
      ['المتابعات', 'تجديدات مجموعات مستحقة', groupRenewals.length],
      [],
      ['طرق الدفع', 'الطريقة', 'المبلغ (العدد)'],
    ];
    for (const [method, totals] of Object.entries(methodTotals)) {
      rows.push([
        'طرق الدفع',
        PAYMENT_METHODS[method] || method,
        `${totals.amount} (${totals.count} عملية)`,
      ]);
    }
    rows.push([], ['الإيصال', 'الطالب', 'المبلغ', 'الطريقة', 'الوقت']);
    for (const p of paidToday) {
      rows.push([
        p.receiptNumber || p.paymentNumber || '',
        p.studentName || '',
        Number(p.amount) || 0,
        PAYMENT_METHODS[String(p.method || '').toUpperCase()] || p.method || '',
        fmtTime(p.paidAt),
      ]);
    }
    const csv = '\uFEFF' + rows.map((row) => row.map(esc).join(',')).join('\r\n');
    const bridge = window.maxpOps;
    if (!bridge?.saveCsv) {
      toast('التصدير غير متاح', 'danger');
      return;
    }
    const res = await bridge.saveCsv({
      filename: `education-ops-report-${todayStr()}.csv`,
      content: csv,
    });
    if (!res?.success) toast(res?.error || 'تعذر حفظ الملف', 'danger');
    else if (!res.canceled) toast(`تم حفظ التقرير: ${res.path || ''}`.trim());
  };

  const exportPdf = async () => {
    const bridge = window.maxpOps;
    if (!bridge?.savePdf) {
      toast('التصدير غير متاح', 'danger');
      return;
    }
    setPdfBusy(true);
    const res = await bridge.savePdf({
      filename: `education-ops-report-${todayStr()}.pdf`,
    });
    setPdfBusy(false);
    if (!res?.success) toast(res?.error || 'تعذر حفظ الملف', 'danger');
    else if (!res.canceled) toast(`تم حفظ التقرير: ${res.path || ''}`.trim());
  };

  return createPortal(
    <div className="print-overlay fixed inset-0 z-40 overflow-y-auto bg-petrol/25 p-4">
      <div className="mx-auto w-full max-w-3xl">
        <section className="print-root w-full rounded-xl border border-line bg-surface p-6 shadow-2xl">
          <header className="flex items-start justify-between gap-4 border-b border-line pb-4">
            <div>
              <h2 className="text-lg font-bold">تقرير إغلاق اليوم</h2>
              <p className="mt-1 text-xs text-muted">
                {companyName || ''} · {fmtDayLabel(new Date())}
              </p>
            </div>
            <div className="text-end text-[11px] text-muted">
              <p>وقت الإصدار</p>
              <p className="font-mono text-xs tabular-nums text-ink" dir="ltr">{fmtTime(new Date().toISOString())}</p>
              {userName && <p className="mt-0.5">بواسطة {userName}</p>}
            </div>
          </header>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted">
              <Spinner />
              جارٍ تجميع التقرير…
            </div>
          ) : error ? (
            <div className="mt-4"><Banner tone="danger">{error}</Banner></div>
          ) : (
            <div className="mt-5 space-y-5">
              <section>
                <h3 className="text-[13px] font-bold">الحصص والحضور</h3>
                <div className="mt-2 grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-line bg-line-subdued text-center">
                  <ReportCell label="حصص اليوم" value={fmtNum(sessions.length)} />
                  <ReportCell label="مؤكدة / مكتملة" value={fmtNum(confirmed)} />
                  <ReportCell label="ملغاة / لم يحضر" value={fmtNum(cancelled)} />
                  <ReportCell label="حضور المجموعات" value={`${fmtNum(presentTotal)} حاضر · ${fmtNum(absentTotal)} غائب`} />
                </div>
              </section>

              <section>
                <h3 className="text-[13px] font-bold">التحصيل</h3>
                <div className="mt-2 grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-line bg-line-subdued text-center">
                  <ReportCell label="محصّل اليوم" value={fmtMoney(collectedToday)} hint={`${fmtNum(paidToday.length)} عملية`} />
                  <ReportCell label="إجمالي المستحق" value={fmtMoney(summary?.outstanding?.amount ?? 0)} hint={`${fmtNum(summary?.outstanding?.count ?? 0)} اشتراك`} />
                  <ReportCell label="أقساط متأخرة" value={fmtMoney(summary?.overdueInstallments?.amount ?? 0)} hint={`${fmtNum(summary?.overdueInstallments?.count ?? 0)} قسط`} />
                  <ReportCell label="متأخرات اشتراكات" value={fmtMoney(dueOverdueAmount)} hint={`${fmtNum(dueOverdueStudents)} طالب`} />
                </div>
                {Object.keys(methodTotals).length > 0 && (
                  <table className="mt-2 w-full text-xs">
                    <thead>
                      <tr className="border-b border-line-subdued text-[11px] text-muted">
                        <th className="py-1.5 text-start font-medium">طريقة الدفع</th>
                        <th className="py-1.5 text-start font-medium">عدد العمليات</th>
                        <th className="py-1.5 text-start font-medium">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(methodTotals).map(([method, totals]) => (
                        <tr key={method} className="border-b border-line-subdued last:border-b-0">
                          <td className="py-1.5 font-medium">{PAYMENT_METHODS[method] || method}</td>
                          <td className="py-1.5 font-mono tabular-nums">{fmtNum(totals.count)}</td>
                          <td className="py-1.5"><Money value={totals.amount} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section>
                <h3 className="text-[13px] font-bold">المتابعات</h3>
                <div className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line-subdued text-center">
                  <ReportCell label="وعود سداد مستحقة" value={`${fmtNum(duePromises.length)} وعد`} hint={fmtMoney(promiseTotal)} />
                  <ReportCell label="تجديدات مجموعات مستحقة" value={`${fmtNum(groupRenewals.length)} طالب`} />
                </div>
              </section>

              <section>
                <h3 className="text-[13px] font-bold">مدفوعات اليوم</h3>
                {paidToday.length === 0 ? (
                  <Empty icon={Receipt}>لا توجد مدفوعات مسجلة اليوم</Empty>
                ) : (
                  <table className="mt-2 w-full">
                    <thead>
                      <tr className="border-b border-line text-[11px] text-muted">
                        <th className="py-1.5 text-start font-medium">الإيصال</th>
                        <th className="py-1.5 text-start font-medium">الطالب</th>
                        <th className="py-1.5 text-start font-medium">المبلغ</th>
                        <th className="py-1.5 text-start font-medium">الطريقة</th>
                        <th className="py-1.5 text-start font-medium">الوقت</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paidToday.map((p: any) => (
                        <tr key={p.id} className="border-b border-line-subdued last:border-b-0">
                          <td className="py-1.5 font-mono text-[11px] tabular-nums" dir="ltr">{p.receiptNumber || p.paymentNumber || '—'}</td>
                          <td className="py-1.5 font-medium">{p.studentName || '—'}</td>
                          <td className="py-1.5"><Money value={p.amount} /></td>
                          <td className="py-1.5 text-muted">{PAYMENT_METHODS[String(p.method || '').toUpperCase()] || p.method || '—'}</td>
                          <td className="py-1.5 font-mono text-[11px] tabular-nums text-muted" dir="ltr">{fmtTime(p.paidAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            </div>
          )}

          <footer className="no-print mt-5 flex items-center justify-between border-t border-line pt-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.print()}
                disabled={loading || Boolean(error)}
              >
                <Printer size={14} />
                طباعة
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void exportPdf()}
                disabled={loading || Boolean(error) || pdfBusy}
              >
                <FileDown size={14} />
                {pdfBusy ? 'جارٍ تجهيز PDF…' : 'تصدير PDF'}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void exportCsv()}
                disabled={loading || Boolean(error)}
              >
                <Download size={14} />
                تصدير Excel (CSV)
              </button>
            </div>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              <X size={14} />
              إغلاق
            </button>
          </footer>
        </section>
      </div>
    </div>,
    document.body
  );
}

function ReportCell({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-surface px-2 py-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-1 text-sm font-semibold">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}
