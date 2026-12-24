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

  return (
    <div className="space-y-4">
      {loadingLogs ? (
        <div className="text-center py-12 text-muted-foreground">
          <div className="inline-block w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mb-2" />
          <p className="text-sm">{t('returns.k_144')}</p>
        </div>
      ) : (
        <>
          {/* Action Filters */}
          <div className="flex gap-2 flex-wrap border-b border-border dark:border-border pb-3">
            <button
              onClick={() => setActivityFilter('')}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                activityFilter === ''
                  ? 'bg-blue-600 dark:bg-primary text-white shadow-xs'
                  : 'bg-muted text-muted-foreground hover:bg-muted dark:hover:bg-muted'
              }`}
            >
              {t('returns.k_13')}{' '}
              <span className="tabular-nums">({activityLog.length})</span>
            </button>
            {Array.from(new Set(activityLog.map((l) => l.action))).map((action) => {
              const meta = ACTION_CONFIG[action];
              const count = activityLog.filter((l) => l.action === action).length;
              return (
                <button
                  key={action}
                  onClick={() => setActivityFilter(action)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                    activityFilter === action
                      ? 'bg-blue-600 dark:bg-primary text-white shadow-xs'
                      : 'bg-muted text-muted-foreground hover:bg-muted dark:hover:bg-muted'
                  }`}
                >
                  {meta?.label || action}
                  <span className="opacity-70 text-[10px] tabular-nums">({count})</span>
                </button>
              );
            })}
          </div>

          {activityLog.filter((l) => !activityFilter || l.action === activityFilter).length === 0 ? (
            <div className="text-center py-12 bg-muted dark:bg-muted rounded-xl border border-dashed border-border dark:border-border text-muted-foreground/80 text-sm">
              {t('returns.k_217')}
            </div>
          ) : (
            <div className="relative border-r-2 border-border dark:border-border me-4 space-y-6">
              {activityLog
                .filter((l) => !activityFilter || l.action === activityFilter)
                .map((log) => {
                  const actionMeta = ACTION_CONFIG[log.action] || {
                    label: log.action,
                    icon: Info,
                    badgeClass:
                      'bg-muted text-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border',
                    borderClass: 'border-gray-400 dark:border-border',
                    dotClass: 'bg-gray-400 dark:bg-muted',
                  };
                  const ActionIcon = actionMeta.icon;
                  let parsedDetails: Record<string, unknown> | null = null;
                  if (log.details && typeof log.details === 'object') {
                    parsedDetails = log.details as Record<string, unknown>;
                  } else if (typeof log.details === 'string') {
                    try {
                      const candidate = JSON.parse(log.details);
                      if (candidate && typeof candidate === 'object') {
                        parsedDetails = candidate as Record<string, unknown>;
                      }
                    } catch {
                      parsedDetails = null;
                    }
                  }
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
                    <div key={log.id} className="relative flex items-start gap-3 mr-[-9px]">
                      {/* Timeline Dot */}
                      <div className="bg-card p-1 rounded-full border-2 border-border dark:border-border shadow-xs shrink-0 mt-0.5">
                        <div className={`w-2.5 h-2.5 rounded-full ${actionMeta.dotClass}`} />
                      </div>

                      {/* Card Surface */}
                      <div className="flex-1 bg-muted dark:bg-muted p-4 rounded-xl border border-border dark:border-border shadow-xs space-y-3">
                        {/* Header: Action Badge + Timestamp */}
                        <div className="flex justify-between items-center flex-wrap gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold border shadow-2xs ${actionMeta.badgeClass}`}
                          >
                            <ActionIcon size={14} />
                            {actionMeta.label}
                          </span>
                          <span className="text-xs text-muted-foreground/80 flex items-center gap-1 tabular-nums">
                            <Calendar size={12} />
                            {new Date(log.createdAt).toLocaleString('ar-EG')}
                          </span>
                        </div>

                        {/* Who did it */}
                        <div className="flex items-center gap-2.5 pt-0.5">
                          {isSystem ? (
                            <div className="w-8 h-8 rounded-full bg-primary/15 dark:bg-primary/15 flex items-center justify-center text-primary shrink-0 border border-primary/30">
                              <Bot size={16} />
                            </div>
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-primary flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-2xs">
                              {initials || <User size={14} />}
                            </div>
                          )}
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-foreground">
                              {fullName}
                            </span>
                            {!aiActorName && log.user?.role && renderRoleBadge(log.user.role)}
                            {isSystem && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/30 dark:bg-primary/15 dark:text-primary dark:border-primary/40">
                                {aiActorName ? 'وكيل ذكي' : 'تلقائي'}
                              </span>
                            )}
                            {!aiActorName && log.user?.email && (
                              <span
                                className="text-xs text-muted-foreground/80 hidden sm:inline"
                                dir="ltr"
                              >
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
                    </div>
                  );
                })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
