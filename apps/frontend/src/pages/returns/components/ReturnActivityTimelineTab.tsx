import React from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar, User, Bot, Info } from 'lucide-react';
import {
  ReturnRequest,
  ActivityLog,
  ReturnShippingCompany,
  ReturnType,
} from '../../../services/returnService';
import { ACTION_CONFIG, renderRoleBadge } from './returnDetailsConstants';
import { ReturnActivityDetails } from './ReturnActivityDetails';
import { formatReturnDateTime } from './returnDateFormat';

interface ReturnActivityTimelineTabProps {
  request: ReturnRequest;
  loadingLogs: boolean;
  activityLog: ActivityLog[];
  activityFilter: string;
  setActivityFilter: (val: string) => void;
  reasons: any[];
  shippingCompanies: ReturnShippingCompany[];
  returnTypes: ReturnType[];
}

const FALLBACK_ACTION = {
  icon: Info,
  badgeClass: 'bg-muted text-foreground border-border/70',
  dotClass: 'bg-muted-foreground',
};

const chipClass = (active: boolean) =>
  `flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition active:scale-[0.97] ${
    active
      ? 'bg-primary text-primary-foreground'
      : 'bg-muted text-muted-foreground hover:text-foreground'
  }`;

const parseDetails = (details: unknown): Record<string, unknown> | null => {
  if (details && typeof details === 'object') return details as Record<string, unknown>;
  if (typeof details !== 'string') return null;
  try {
    const candidate = JSON.parse(details);
    return candidate && typeof candidate === 'object' ? (candidate as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

export const ReturnActivityTimelineTab: React.FC<ReturnActivityTimelineTabProps> = ({
  request,
  loadingLogs,
  activityLog,
  activityFilter,
  setActivityFilter,
  reasons,
  shippingCompanies,
  returnTypes,
}) => {
  const { t } = useTranslation();

  if (loadingLogs) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        <div className="mb-2 inline-block h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <p className="text-sm">{t('returns.k_144')}</p>
      </div>
    );
  }

  const visibleLogs = activityLog.filter((l) => !activityFilter || l.action === activityFilter);

  return (
    <div className="space-y-4">
      {/* Action Filters */}
      <div className="-mx-4 flex gap-2 overflow-x-auto scrollbar-none border-b border-border/70 px-4 pb-3 sm:mx-0 sm:px-0">
        <button type="button" onClick={() => setActivityFilter('')} className={chipClass(activityFilter === '')}>
          {t('returns.k_13')}
          <span className="font-mono text-[10px] tabular-nums opacity-70">({activityLog.length})</span>
        </button>
        {Array.from(new Set(activityLog.map((l) => l.action))).map((action) => (
          <button
            key={action}
            type="button"
            onClick={() => setActivityFilter(action)}
            className={chipClass(activityFilter === action)}
          >
            {ACTION_CONFIG[action]?.label || action}
            <span className="font-mono text-[10px] tabular-nums opacity-70">
              ({activityLog.filter((l) => l.action === action).length})
            </span>
          </button>
        ))}
      </div>

      {visibleLogs.length === 0 ? (
        <div className="rounded-md bg-muted/40 py-12 text-center text-sm text-muted-foreground">
          {t('returns.k_217')}
        </div>
      ) : (
        <ol className="relative ms-2 space-y-6 border-s-2 border-border/70">
          {visibleLogs.map((log) => {
            const actionMeta = ACTION_CONFIG[log.action] || { ...FALLBACK_ACTION, label: log.action };
            const ActionIcon = actionMeta.icon;
            const parsedDetails = parseDetails(log.details);
            const aiActorName =
              parsedDetails?.actorType === 'AI_AGENT' &&
              typeof parsedDetails?.actorName === 'string' &&
              parsedDetails.actorName.trim()
                ? parsedDetails.actorName.trim()
                : null;
            const isSystem = Boolean(aiActorName) || !log.user || !log.user.id;
            const fullName =
              aiActorName ||
              (log.user
                ? [log.user.firstName, log.user.lastName].filter(Boolean).join(' ') ||
                  log.user.email ||
                  'مستخدم'
                : 'النظام الآلي');
            const initials = fullName
              .split(' ')
              .filter(Boolean)
              .map((n) => n[0])
              .slice(0, 2)
              .join('');

            return (
              <li key={log.id} className="relative -ms-[9px] flex items-start gap-3">
                {/* Timeline Dot */}
                <div className="mt-0.5 shrink-0 rounded-full border-2 border-border/70 bg-card p-1">
                  <div className={`h-2.5 w-2.5 rounded-full ${actionMeta.dotClass}`} />
                </div>

                <div className="min-w-0 flex-1 space-y-2.5">
                  {/* Header: Action Badge + Timestamp */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${actionMeta.badgeClass}`}
                    >
                      <ActionIcon size={14} />
                      {actionMeta.label}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                      <Calendar size={12} />
                      {formatReturnDateTime(log.createdAt)}
                    </span>
                  </div>

                  {/* Who did it */}
                  <div className="flex items-center gap-2.5">
                    {isSystem ? (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Bot size={16} />
                      </div>
                    ) : (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                        {initials || <User size={14} />}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{fullName}</span>
                      {!aiActorName && log.user?.role && renderRoleBadge(log.user.role)}
                      {isSystem && (
                        <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          {aiActorName ? 'وكيل ذكي' : 'تلقائي'}
                        </span>
                      )}
                      {!aiActorName && log.user?.email && (
                        <span className="hidden text-xs text-muted-foreground sm:inline" dir="ltr">
                          ({log.user.email})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* What was done */}
                  <ReturnActivityDetails
                    log={log}
                    request={request}
                    reasons={reasons}
                    shippingCompanies={shippingCompanies}
                    returnTypes={returnTypes}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};
