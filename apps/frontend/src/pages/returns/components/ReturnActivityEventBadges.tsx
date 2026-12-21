import React from 'react';
import { Bot, ArrowRightLeft, PlusCircle } from 'lucide-react';
import {
  FIELD_LABELS,
  CONTACT_RESULTS_MAP,
} from './returnDetailsConstants';

export interface ReturnActivityEventBadgesProps {
  action: string;
  details: unknown;
}

const PANEL = 'rounded-md bg-muted/40 p-2.5 text-xs';

export const ReturnActivityEventBadges: React.FC<ReturnActivityEventBadgesProps> = ({
  action,
  details,
}) => {
  const detailsObj = (typeof details === 'object' && details !== null ? details : {}) as Record<string, unknown>;

  if (action === 'AUTO_CREATED') {
    return (
      <div className={`${PANEL} flex items-center gap-2 text-foreground`}>
        <Bot size={16} className="shrink-0 text-primary" />
        <span>
          {typeof details === 'string' && details.length > 0
            ? details
            : 'تم إنشاء طلب الإرجاع تلقائياً بواسطة النظام لتحديث حالة الطلب إلى مرتجع'}
        </span>
      </div>
    );
  }

  if (action === 'CONTACT_ATTEMPT') {
    const method = (detailsObj.method as string) || 'PHONE';
    const result = (detailsObj.result as string) || 'NO_ANSWER';
    const notes = detailsObj.notes as string | undefined;

    return (
      <div className={`${PANEL} space-y-1.5`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-muted-foreground">وسيلة التواصل:</span>
          <span className="font-semibold text-foreground">
            {method === 'WHATSAPP' ? 'واتساب (WhatsApp)' : 'مكالمة هاتفية (Phone)'}
          </span>
          <span className="text-muted-foreground/60">•</span>
          <span className="text-muted-foreground">النتيجة:</span>
          <span className="font-semibold text-primary">
            {CONTACT_RESULTS_MAP[result] || result}
          </span>
        </div>
        {notes && (
          <p className="mt-1 border-t border-border/70 pt-1 text-xs text-foreground">
            &ldquo;{notes}&rdquo;
          </p>
        )}
      </div>
    );
  }

  if (action === 'STATUS_CHANGE') {
    const fromVal = String(detailsObj.from || '…');
    const toVal = String(detailsObj.to || '…');
    const reason = detailsObj.reason as string | undefined;

    return (
      <div className={`${PANEL} space-y-1`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">تغيير الحالة:</span>
          <span className="rounded border border-border/70 bg-card px-2 py-0.5 font-mono font-semibold text-foreground">
            {fromVal}
          </span>
          <ArrowRightLeft size={12} className="text-muted-foreground" />
          <span className="rounded border border-warning/40 bg-warning/15 px-2 py-0.5 font-mono font-semibold text-foreground">
            {toVal}
          </span>
        </div>
        {reason && <p className="mt-1 text-xs text-muted-foreground">السبب: {reason}</p>}
      </div>
    );
  }

  if (action === 'UPDATED') {
    const description = (detailsObj.description as string) || 'تم تعديل بيانات طلب الإرجاع:';
    const changes = detailsObj.changes as Record<string, { from?: unknown; to?: unknown }> | undefined;

    return (
      <div className={`${PANEL} space-y-2`}>
        <span className="block font-medium text-foreground">{description}</span>
        {changes && (
          <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Object.entries(changes).map(([field, change]) => (
              <div key={field} className="rounded bg-card px-2 py-1.5 text-xs">
                <span className="mb-0.5 block text-[11px] text-muted-foreground">
                  {FIELD_LABELS[field] || field}
                </span>
                <span className="me-1 text-destructive line-through tabular-nums">
                  {String(change?.from ?? 'فارغ')}
                </span>
                <span className="font-semibold text-success tabular-nums">
                  {' '}← {String(change?.to ?? 'فارغ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (action === 'NOTE_ADDED') {
    const noteText =
      detailsObj.note
        ? String(detailsObj.note)
        : typeof details === 'string'
        ? details
        : null;

    return (
      <div className={PANEL}>
        <span className="mb-1 block text-muted-foreground">الملاحظة:</span>
        <p className="font-medium text-foreground">
          {noteText || 'تم تحديث الملاحظات الإدارية'}
        </p>
      </div>
    );
  }

  if (action === 'CREATED') {
    return (
      <div className={`${PANEL} flex items-center gap-2 text-foreground`}>
        <PlusCircle size={15} className="shrink-0 text-info" />
        <span>تم إنشاء طلب الإرجاع في النظام</span>
      </div>
    );
  }

  return null;
};
