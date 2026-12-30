import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  MagnifyingGlassIcon,
  XMarkIcon,
  UserGroupIcon,
  CalendarDaysIcon,
  TagIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';
import {
  UnifiedTaskFilters,
  defaultUnifiedTaskFilters,
  serializeUnifiedFiltersToQuery,
  persistUnifiedFilters,
} from './taskFilterEngine';
import { buildApiUrl } from '../../utils/urlHelper';
import { companyHeaders } from '../../services/companyApi';
import tokenManager from '../../utils/tokenManager';
import { DateInput } from '../ui/DateInput';
import { toLocalDay } from '../../pages/tasks/tasks-page/helpers';

export interface TeamMember {
  id: string;
  name?: string;
  firstName?: string;
  lastName?: string;
}

export interface TaskUnifiedFilterBarProps {
  filters: UnifiedTaskFilters;
  onFiltersChange: (filters: UnifiedTaskFilters) => void;
  users?: TeamMember[];
  companies?: Array<{ id: string }>;
  totalCount?: number;
  filteredCount?: number;
  className?: string;
  onRefresh?: () => void;
  isLoading?: boolean;
}

export const TaskUnifiedFilterBar: React.FC<TaskUnifiedFilterBarProps> = ({
  filters,
  onFiltersChange,
  users: propUsers,
  companies,
  totalCount,
  filteredCount,
  className = '',
  onRefresh,
  isLoading = false,
}) => {
  const [internalUsers, setInternalUsers] = useState<TeamMember[]>([]);
  const [tagInput, setTagInput] = useState(filters.tag && filters.tag !== 'all' ? filters.tag : '');

  // Synchronize internal tagInput with filters
  useEffect(() => {
    setTagInput(filters.tag && filters.tag !== 'all' ? filters.tag : '');
  }, [filters.tag]);

  const companyIdsKey = useMemo(
    () => (companies && companies.length > 0 ? companies.map((c) => c.id).join(',') : ''),
    [companies]
  );

  // Fetch company users if not provided through props
  useEffect(() => {
    if (propUsers && propUsers.length > 0) return;
    let isCancelled = false;
    const fetchUsers = async () => {
      try {
        const token = tokenManager.getAccessToken();
        if (!token) return;
        if (!companyIdsKey) {
          const res = await fetch(buildApiUrl('tasks/company-users'), {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const data = (await res.json()) as { success?: boolean; data?: TeamMember[] };
            if (data.success && Array.isArray(data.data) && !isCancelled) {
              setInternalUsers(data.data);
            }
          }
          return;
        }
        const ids = companyIdsKey.split(',');
        const lists = await Promise.all(
          ids.map(async (companyId): Promise<TeamMember[]> => {
            try {
              const res = await fetch(buildApiUrl('tasks/company-users'), {
                headers: { Authorization: `Bearer ${token}`, ...companyHeaders(companyId) },
              });
              if (res.status === 403 || res.ok === false) return [];
              const data = (await res.json()) as { success?: boolean; data?: TeamMember[] };
              return data.success && Array.isArray(data.data) ? data.data : [];
            } catch {
              return [];
            }
          })
        );
        if (isCancelled) return;
        const unique = new Map<string, TeamMember>();
        lists.forEach((list) => {
          list.forEach((member) => {
            if (!unique.has(member.id)) unique.set(member.id, member);
          });
        });
        setInternalUsers(Array.from(unique.values()));
      } catch (err) {
        console.warn('[TaskUnifiedFilterBar] Failed to load company users:', err);
      }
    };
    fetchUsers();
    return () => {
      isCancelled = true;
    };
  }, [propUsers, companyIdsKey]);

  const teamList = useMemo(() => {
    return (propUsers && propUsers.length > 0) ? propUsers : internalUsers;
  }, [propUsers, internalUsers]);

  // Helper to update individual filter keys
  const updateFilter = useCallback(
    (key: keyof UnifiedTaskFilters, value: string) => {
      const next: UnifiedTaskFilters = { ...filters, [key]: value };
      persistUnifiedFilters(next);
      onFiltersChange(next);

      // Sync with URL params without page reload
      try {
        const queryStr = serializeUnifiedFiltersToQuery(next, new URLSearchParams(window.location.search));
        const newUrl = `${window.location.pathname}${queryStr}${window.location.hash}`;
        window.history.replaceState(null, '', newUrl);
      } catch {}
    },
    [filters, onFiltersChange]
  );

  // Date range preset handlers
  const handleDatePreset = (preset: 'all' | 'today' | '7days' | '30days') => {
    const today = toLocalDay();
    if (preset === 'all') {
      const next: UnifiedTaskFilters = { ...filters, dueDateFrom: '', dueDateTo: '' };
      persistUnifiedFilters(next);
      onFiltersChange(next);
      return;
    }
    if (preset === 'today') {
      const next: UnifiedTaskFilters = { ...filters, dueDateFrom: today, dueDateTo: today };
      persistUnifiedFilters(next);
      onFiltersChange(next);
      return;
    }
    if (preset === '7days') {
      const past = toLocalDay(new Date(Date.now() - 7 * 86400000));
      const next: UnifiedTaskFilters = { ...filters, dueDateFrom: past, dueDateTo: today };
      persistUnifiedFilters(next);
      onFiltersChange(next);
      return;
    }
    if (preset === '30days') {
      const past = toLocalDay(new Date(Date.now() - 30 * 86400000));
      const next: UnifiedTaskFilters = { ...filters, dueDateFrom: past, dueDateTo: today };
      persistUnifiedFilters(next);
      onFiltersChange(next);
      return;
    }
  };

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filters.search.trim()) count++;
    if (filters.assignedTo && filters.assignedTo !== 'all') count++;
    if (filters.status && filters.status !== 'all') count++;
    if (filters.priority && filters.priority !== 'all') count++;
    if (filters.dueDateFrom || filters.dueDateTo) count++;
    if (filters.tag && filters.tag !== 'all') count++;
    return count;
  }, [filters]);

  const handleReset = () => {
    persistUnifiedFilters(defaultUnifiedTaskFilters);
    onFiltersChange(defaultUnifiedTaskFilters);
    try {
      const queryStr = serializeUnifiedFiltersToQuery(defaultUnifiedTaskFilters, new URLSearchParams(window.location.search));
      const newUrl = `${window.location.pathname}${queryStr}${window.location.hash}`;
      window.history.replaceState(null, '', newUrl);
    } catch {}
  };

  return (
    <div
      className={`relative rounded-xl border border-border/70 bg-card/80 p-2.5 shadow-sm backdrop-blur-sm transition-all ${className}`}
      dir="rtl"
    >
      <div className="flex flex-wrap items-center gap-2">
        {/* 1. Fast Omnisearch Text Input */}
        <div className="relative min-w-[200px] flex-1">
          <MagnifyingGlassIcon className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/70" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => updateFilter('search', e.target.value)}
            placeholder="بحث بالعنوان، الوصف، المكلف، كود المهمة #id..."
            className="h-8 w-full rounded-lg border border-border/60 bg-background/90 pe-8 ps-7 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => updateFilter('search', '')}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              title="مسح البحث"
            >
              <XMarkIcon className="size-3.5" />
            </button>
          )}
        </div>

        {/* 2. Team Member (Assigned User) Filter Dropdown */}
        <div className="flex items-center gap-1">
          <UserGroupIcon className="size-4 text-muted-foreground/70" />
          <select
            value={filters.assignedTo}
            onChange={(e) => updateFilter('assignedTo', e.target.value)}
            className="h-8 rounded-lg border border-border/60 bg-background/90 px-2 text-xs font-medium text-foreground focus:border-primary focus:outline-none"
            title="تصفية حسب المسؤول"
          >
            <option value="all">كافة أعضاء الفريق</option>
            {teamList.map((u) => {
              const displayName =
                u.name ||
                `${u.firstName || ''} ${u.lastName || ''}`.trim() ||
                u.id;
              return (
                <option key={u.id} value={u.id}>
                  {displayName}
                </option>
              );
            })}
          </select>
        </div>

        {/* 3. Status Filter Dropdown */}
        <select
          value={filters.status}
          onChange={(e) => updateFilter('status', e.target.value)}
          className="h-8 rounded-lg border border-border/60 bg-background/90 px-2 text-xs font-medium text-foreground focus:border-primary focus:outline-none"
          title="تصفية حسب الحالة"
        >
          <option value="all">كافة الحالات</option>
          <option value="pending">في الانتظار</option>
          <option value="in_progress">قيد التنفيذ</option>
          <option value="in_review">بانتظار المراجعة</option>
          <option value="revision">تحتاج مراجعة</option>
          <option value="completed">مكتملة</option>
          <option value="cancelled">ملغاة</option>
        </select>

        {/* 4. Priority Filter Dropdown */}
        <select
          value={filters.priority}
          onChange={(e) => updateFilter('priority', e.target.value)}
          className="h-8 rounded-lg border border-border/60 bg-background/90 px-2 text-xs font-medium text-foreground focus:border-primary focus:outline-none"
          title="تصفية حسب الأولوية"
        >
          <option value="all">كافة الأولويات</option>
          <option value="urgent">عاجل 🚨</option>
          <option value="high">عالي ⚡</option>
          <option value="medium">متوسط</option>
          <option value="low">منخفض</option>
        </select>

        {/* 5. Date Filter (Quick range or custom) */}
        <div className="flex items-center gap-1">
          <CalendarDaysIcon className="size-4 text-muted-foreground/70" />
          <select
            value={
              !filters.dueDateFrom && !filters.dueDateTo
                ? 'all'
                : filters.dueDateFrom === filters.dueDateTo && filters.dueDateFrom === toLocalDay()
                ? 'today'
                : 'custom'
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'all' || val === 'today') {
                handleDatePreset(val);
              } else {
                // The date fields show once a date is set, so start from today.
                onFiltersChange({ ...filters, dueDateFrom: toLocalDay(), dueDateTo: '' });
              }
            }}
            className="h-8 rounded-lg border border-border/60 bg-background/90 px-2 text-xs font-medium text-foreground focus:border-primary focus:outline-none"
            title="تصفية حسب الموعد"
          >
            <option value="all">كافة المواعيد</option>
            <option value="today">اليوم</option>
            <option value="custom">مخصص...</option>
          </select>

          {/* Quick Date Inputs if custom */}
          {(filters.dueDateFrom || filters.dueDateTo) && (
            <div className="flex items-center gap-1 text-xs">
              <DateInput
                value={filters.dueDateFrom}
                onChange={(e) => updateFilter('dueDateFrom', e.target.value)}
                className="h-8 rounded-lg border border-border/60 bg-background/90 px-1 text-[11px] text-foreground focus:outline-none"
                title="من تاريخ"
              />
              <span className="text-muted-foreground">-</span>
              <DateInput
                value={filters.dueDateTo}
                onChange={(e) => updateFilter('dueDateTo', e.target.value)}
                className="h-8 rounded-lg border border-border/60 bg-background/90 px-1 text-[11px] text-foreground focus:outline-none"
                title="إلى تاريخ"
              />
            </div>
          )}
        </div>

        {/* 6. Tag Filter */}
        <div className="relative flex items-center">
          <TagIcon className="pointer-events-none absolute start-2 size-3.5 text-muted-foreground/70" />
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                updateFilter('tag', tagInput.trim() || 'all');
              }
            }}
            onBlur={() => {
              if (tagInput.trim() !== (filters.tag === 'all' ? '' : filters.tag)) {
                updateFilter('tag', tagInput.trim() || 'all');
              }
            }}
            placeholder="التاجات..."
            className="h-8 w-24 rounded-lg border border-border/60 bg-background/90 ps-6 pe-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none sm:w-28"
            title="اضغط Enter للتطبيق"
          />
        </div>

        {/* 8. Reset Button */}
        {activeFiltersCount > 0 && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-destructive/20 bg-destructive/10 px-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 dark:text-destructive"
            title="تصفير كل الفلاتر"
          >
            <XMarkIcon className="size-3.5" />
            <span>تصفير</span>
          </button>
        )}

        {/* 9. Refresh Button */}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex size-8 items-center justify-center rounded-lg border border-border/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            title="تحديث البيانات"
          >
            <ArrowPathIcon className={`size-3.5 ${isLoading ? 'animate-spin text-primary' : ''}`} />
          </button>
        )}

        {/* 10. Result Count Badge */}
        {filteredCount !== undefined && (
          <div className="me-auto flex items-center gap-1 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{filteredCount}</span>
            {totalCount !== undefined && totalCount !== filteredCount && (
              <span>من أصل <span className="tabular-nums">{totalCount}</span></span>
            )}
            <span>مهمة</span>
          </div>
        )}
      </div>

    </div>
  );
};
