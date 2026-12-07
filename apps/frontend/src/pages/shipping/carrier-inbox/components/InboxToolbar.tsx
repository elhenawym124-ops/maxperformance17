import {
  ArrowPathIcon,
  CloudArrowDownIcon,
  Cog6ToothIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import type { InboxFilters, ProviderSummary } from '../types';
import { STATUS_FILTER_OPTIONS, providerLabel } from '../format';

interface InboxToolbarProps {
  filters: InboxFilters;
  onChange: (patch: Partial<InboxFilters>) => void;
  providers: ProviderSummary[];
  unreadTotal: number;
  syncing: boolean;
  discovering: boolean;
  onSync: () => void;
  onDiscover: () => void;
  onOpenSettings: () => void;
}

const selectClass =
  'h-9 shrink-0 whitespace-nowrap rounded-lg border border-border/70 bg-background px-2.5 text-xs font-medium text-foreground outline-none transition-colors focus:border-primary/60 focus:ring-2 focus:ring-primary/25';

export function InboxToolbar({
  filters,
  onChange,
  providers,
  unreadTotal,
  syncing,
  discovering,
  onSync,
  onDiscover,
  onOpenSettings,
}: InboxToolbarProps) {
  return (
    <div className="border-b border-border/70">
      <div className="flex items-center gap-2 p-2.5">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlassIcon
            className="pointer-events-none absolute inset-y-0 start-2.5 my-auto size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            data-testid="search-input"
            value={filters.search}
            onChange={(event) => onChange({ search: event.target.value })}
            placeholder="ابحث بكود التذكرة أو الموضوع"
            aria-label="بحث في محادثات شركات الشحن"
            className="h-9 w-full rounded-lg border border-border/70 bg-background ps-9 pe-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary/60 focus:ring-2 focus:ring-primary/25"
          />
        </div>

        <button
          type="button"
          data-testid="sync-button"
          onClick={onSync}
          disabled={syncing}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60"
        >
          <ArrowPathIcon className={`size-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span className="hidden sm:inline">{syncing ? 'جاري المزامنة…' : 'مزامنة'}</span>
        </button>

        <button
          type="button"
          data-testid="discover-button"
          onClick={onDiscover}
          disabled={discovering}
          title="جلب تذاكر شركة الشحن المفتوحة"
          aria-label="جلب تذاكر شركة الشحن المفتوحة"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-60"
        >
          <CloudArrowDownIcon className={`size-4 ${discovering ? 'animate-pulse' : ''}`} aria-hidden="true" />
        </button>

        <button
          type="button"
          data-testid="settings-button"
          onClick={onOpenSettings}
          title="إعدادات الوكيل"
          aria-label="إعدادات الوكيل"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
        >
          <Cog6ToothIcon className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-2.5 pb-2.5">
        <select
          data-testid="status-filter"
          value={filters.status}
          onChange={(event) => onChange({ status: event.target.value })}
          aria-label="تصفية بالحالة"
          className={selectClass}
        >
          {STATUS_FILTER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {providers.length > 1 && (
          <select
            value={filters.providerKey}
            onChange={(event) => onChange({ providerKey: event.target.value })}
            aria-label="تصفية بشركة الشحن"
            className={selectClass}
          >
            <option value="all">كل شركات الشحن</option>
            {providers.map((provider) => (
              <option key={provider.providerKey} value={provider.providerKey}>
                {providerLabel(provider.providerKey)} ({provider.count})
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          data-testid="unread-toggle"
          onClick={() => onChange({ unreadOnly: !filters.unreadOnly })}
          aria-pressed={filters.unreadOnly}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors active:scale-[0.97] ${
            filters.unreadOnly
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-border/70 text-muted-foreground hover:bg-muted'
          }`}
        >
          غير المقروء
          {unreadTotal > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold leading-4 text-primary-foreground tabular-nums">
              {unreadTotal}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
