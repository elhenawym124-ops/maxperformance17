import React from 'react';
import { ShieldAlert, AlertTriangle, Clock, RefreshCw, Cpu, Building2, Search, Filter } from 'lucide-react';

export interface AiIncident {
  id: string;
  companyId: string;
  companyName: string;
  conversationId?: string | null;
  errorType: string;
  errorMessage?: string | null;
  createdAt: string;
  category: string;
  channel: string;
  toolName: string;
  /** False for a failed reply: there is no tool to stop or to check. */
  isTool: boolean;
  arguments: Record<string, any>;
  userMessage?: string | null;
  agentId: string | null;
  model: string | null;
  latencyMs: number;
  stack?: string | null;
  isolated?: boolean;
}

interface IncidentStreamPaneProps {
  incidents: AiIncident[];
  selectedId: string | null;
  onSelect: (incident: AiIncident) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
  categories: Record<string, number>;
  activeChannel: string;
  onChannelChange: (channel: string) => void;
  channels: Record<string, number>;
  onLoadMore?: () => void;
  loading: boolean;
  failed: boolean;
  onRefresh: () => void;
}

const CHANNEL_LABELS: Record<string, string> = {
  staff: 'شات الموظفين',
  whatsapp: 'واتساب',
  facebook: 'فيسبوك',
  instagram: 'إنستجرام',
  telegram: 'تليجرام',
  web_chat: 'شات الموقع',
  marketing_studio: 'استوديو التسويق',
  external_api: 'ربط خارجي',
};
export const channelLabel = (channel: string) => CHANNEL_LABELS[channel] || channel;

export const incidentTitle = (incident: AiIncident) =>
  incident.toolName === 'customer_reply' ? 'عميل ماوصلهوش رد' : incident.toolName;

const FILTERS: Array<[string, string]> = [
  ['ALL', 'كل الأعطال'],
  ['UPSTREAM_TIMEOUT', 'مهلة أو اتصال'],
  ['AUTH_FAIL', 'صلاحية أو ربط'],
  ['POLICY_BLOCKED', 'رصيد أو حد'],
  ['SCHEMA_MISMATCH', 'بيانات ناقصة'],
  ['SYSTEM_ERROR', 'خطأ داخلي'],
  ['TOOL_REFUSED', 'رفض من الأداة'],
];

const chip = (active: boolean) =>
  `flex flex-shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 transition-transform active:scale-[0.97] ${
    active ? 'border-foreground bg-foreground font-semibold text-background' : 'border-border/70 bg-card text-foreground'
  }`;

const CATEGORY_STYLES: Record<string, { label: string; badge: string }> = {
  AUTH_FAIL: {
    label: 'صلاحية أو ربط',
    badge: 'bg-rose-50 dark:bg-destructive/15 text-destructive dark:text-destructive border-destructive/80 dark:border-destructive/60',
  },
  UPSTREAM_TIMEOUT: {
    label: 'مهلة أو اتصال',
    badge: 'bg-amber-50 dark:bg-warning/15 text-warning dark:text-warning border-warning/80 dark:border-warning/60',
  },
  SCHEMA_MISMATCH: {
    label: 'بيانات ناقصة',
    badge: 'bg-sky-50 dark:bg-info/15 text-info dark:text-info border-info/80 dark:border-info/60',
  },
  POLICY_BLOCKED: {
    label: 'رصيد أو حد',
    badge: 'bg-purple-50 dark:bg-primary/15 text-primary dark:text-primary border-primary/80 dark:border-primary/60',
  },
  SYSTEM_ERROR: {
    label: 'خطأ داخلي',
    badge: 'bg-slate-100 dark:bg-muted text-foreground dark:text-muted-foreground border-border dark:border-border',
  },
  TOOL_REFUSED: { label: 'رفض من الأداة', badge: 'bg-card text-muted-foreground border-border/70' },
};

export const IncidentStreamPane: React.FC<IncidentStreamPaneProps> = ({
  incidents,
  selectedId,
  onSelect,
  searchQuery,
  onSearchChange,
  activeCategory,
  onCategoryChange,
  categories,
  activeChannel,
  onChannelChange,
  channels,
  onLoadMore,
  loading,
  failed,
  onRefresh,
}) => {
  return (
    <div className="flex flex-col h-full bg-white dark:bg-muted border-e border-border dark:border-border min-w-0">
      {/* Search & Category Filter Bar */}
      <div className="p-3 border-b border-border dark:border-border space-y-2 bg-muted dark:bg-muted">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="البحث باسم الأداة، الشركة، أو رسالة الخطأ..."
              className="w-full ps-8 pe-3 py-1.5 text-xs rounded-lg border border-border dark:border-border bg-white dark:bg-muted text-foreground dark:text-muted-foreground placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="p-1.5 rounded-lg border border-border dark:border-border hover:bg-white dark:hover:bg-muted text-muted-foreground dark:text-muted-foreground transition-colors disabled:opacity-50"
            title="تحديث البيانات"
            aria-label="تحديث البيانات"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Filter Categories Horizontal Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 text-[11px]">
          {['ALL', ...Object.keys(channels).sort((a, b) => channels[b]! - channels[a]!)].map((name) => (
            <button key={name} type="button" onClick={() => onChannelChange(name)} className={chip(activeChannel === name)}>
              {name === 'ALL' ? 'كل القنوات' : channelLabel(name)}
              {name !== 'ALL' && <span className="font-mono tabular-nums opacity-70">{channels[name]}</span>}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 text-[11px]">
          {FILTERS.filter(([name]) => name === 'ALL' || name === activeCategory || categories[name]).map(([name, label]) => (
            <button key={name} type="button" onClick={() => onCategoryChange(name)} className={chip(activeCategory === name)}>
              {label}
              {name !== 'ALL' && <span className="font-mono tabular-nums opacity-70">{categories[name] || 0}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* High-Density Incident Timeline Stream */}
      <div className="flex-1 overflow-y-auto divide-y divide-border dark:divide-border">
        {incidents.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground dark:text-muted-foreground space-y-2">
            <ShieldAlert className={`h-6 w-6 mx-auto opacity-70 ${failed ? 'text-destructive' : 'text-success'}`} />
            <p className="font-semibold text-foreground dark:text-muted-foreground">
              {loading ? 'جاري التحميل' : failed ? 'تعذر تحميل الأعطال' : 'لا توجد أعطال مسجلة في الفترة دي'}
            </p>
          </div>
        ) : (
          incidents.map((inc) => {
            const isSelected = selectedId === inc.id;
            const style = CATEGORY_STYLES[inc.category] || CATEGORY_STYLES.SYSTEM_ERROR!;
            const timeFormatted = new Date(inc.createdAt).toLocaleString('ar-EG', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={inc.id}
                onClick={() => onSelect(inc)}
                className={`p-3 text-right cursor-pointer transition-colors border-r-2 ${
                  isSelected
                    ? 'bg-indigo-50/60 dark:bg-primary/15 border-r-indigo-600'
                    : 'hover:bg-slate-50/80 dark:hover:bg-muted border-r-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${style.badge}`}
                    >
                      {style.label}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{channelLabel(inc.channel)}</span>
                    {inc.isolated && (
                      <span className="font-mono text-[9px] px-1.5 py-0.5 rounded border font-semibold bg-destructive/10 text-destructive border-destructive dark:bg-destructive/15 dark:text-destructive">
                        موقوفة
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground font-mono tabular-nums">
                    <span>{inc.latencyMs ? `${inc.latencyMs}ms` : '—'}</span>
                    <span>·</span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {timeFormatted}
                    </span>
                  </div>
                </div>

                {/* Tool signature headline */}
                <div className={`truncate text-xs font-bold text-foreground ${inc.isTool ? 'font-mono' : ''}`}>
                  {incidentTitle(inc)}
                </div>

                {/* Tenant & Agent Context */}
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground dark:text-muted-foreground mt-1 truncate">
                  <span className="flex items-center gap-1 font-medium text-foreground dark:text-muted-foreground">
                    <Building2 className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                    <span className="truncate max-w-[140px]">{inc.companyName}</span>
                  </span>
                  {inc.agentId && (
                    <span className="truncate font-mono text-[10px] text-muted-foreground">{inc.agentId}</span>
                  )}
                </div>

                {/* Error message snippet */}
                {inc.errorMessage && (
                  <p className="text-[11px] text-destructive dark:text-destructive truncate mt-1">
                    {inc.errorMessage}
                  </p>
                )}
              </div>
            );
          })
        )}
        {onLoadMore && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loading}
            className="w-full cursor-pointer p-3 text-center text-xs font-semibold text-primary disabled:opacity-50"
          >
            عرض المزيد
          </button>
        )}
      </div>
    </div>
  );
};
