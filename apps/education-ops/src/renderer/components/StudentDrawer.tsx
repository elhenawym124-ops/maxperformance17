import { fmtNum, personName } from '../lib/format';
import { PAYMENT_STATUS } from '../lib/labels';
import { Drawer } from './Drawer';
import { StatusChip } from './StatusChip';

export function StudentDrawer({
  student,
  canCollect,
  onClose,
  onCollect,
}: {
  student: any;
  canCollect: boolean;
  onClose: () => void;
  onCollect: (enrollment: any, remaining: number) => void;
}) {
  const guardian = student.customer || {};
  const enrollments: any[] = Array.isArray(student.enrollments) ? student.enrollments : [];

  return (
    <Drawer
      title={personName(student.firstName, student.lastName) || 'طالب'}
      subtitle={`كود ${student.code || '—'}${student.isActive === false ? ' · غير نشط' : ''}`}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-px border-b border-line bg-line-subdued">
        <Cell label="السن" value={student.age != null ? `${fmtNum(student.age)} سنة` : '—'} />
        <Cell label="المرحلة" value={student.grade || '—'} />
        <Cell label="الهاتف" value={student.phone || '—'} mono />
        <Cell label="ولي الأمر" value={personName(guardian.firstName, guardian.lastName) || '—'} />
        <Cell label="هاتف ولي الأمر" value={guardian.phone || student.phone2 || '—'} mono />
        <Cell label="المستوى الحالي" value={student.currentLevel != null ? `المستوى ${fmtNum(student.currentLevel)}` : '—'} />
      </div>

      <div className="px-4 py-3">
        <h3 className="mb-2 text-[13px] font-bold">الاشتراكات النشطة</h3>
        {enrollments.length === 0 ? (
          <p className="text-[11px] text-muted">لا توجد اشتراكات نشطة</p>
        ) : (
          enrollments.map((e: any) => {
            const total = Number(e.finalAmount ?? e.package?.price ?? 0);
            const paid = Number(e.amountPaid ?? 0);
            const remaining = Math.max(0, total - paid);
            const status = PAYMENT_STATUS[e.paymentStatus] || { label: e.paymentStatus || '—', tone: 'neutral' as const };
            return (
              <div key={e.id} className="mb-2 rounded-lg border border-line-subdued p-3 last:mb-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">{e.package?.name || 'باقة'}</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {e.teacher?.name ? `المدرب: ${e.teacher.name}` : 'بدون مدرب'}
                      {e.remainingHours != null ? ` · متبقي ${fmtNum(e.remainingHours)} ساعة` : ''}
                    </p>
                  </div>
                  <StatusChip label={status.label} tone={status.tone} />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-muted">
                    مدفوع <span className="font-mono tabular-nums text-ink">{fmtNum(paid)}</span> من{' '}
                    <span className="font-mono tabular-nums text-ink">{fmtNum(total)}</span> ج.م
                  </p>
                  {canCollect && remaining > 0 && (
                    <button type="button" className="btn btn-accent !py-1" onClick={() => onCollect(e, remaining)}>
                      تحصيل دفعة
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {student.notes && (
        <div className="border-t border-line-subdued px-4 py-3">
          <h3 className="mb-1 text-[13px] font-bold">ملاحظات</h3>
          <p className="text-[11px] leading-5 text-muted">{student.notes}</p>
        </div>
      )}
    </Drawer>
  );
}

function Cell({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="bg-surface px-4 py-2.5">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`mt-0.5 truncate text-xs font-medium ${mono ? 'font-mono tabular-nums' : ''}`} dir={mono ? 'ltr' : undefined}>
        {value}
      </p>
    </div>
  );
}
