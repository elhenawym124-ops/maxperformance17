import React, { useState, useEffect, useCallback } from 'react';
import { ShieldAlert, Zap, Clock, Activity, Cpu, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../hooks/useAuthSimple';
import { IncidentStreamPane, AiIncident } from './IncidentStreamPane';
import { IncidentTraceInspector } from './IncidentTraceInspector';
import { errorText, incidentsApi, type ToolBlock } from './incidentsApi';

const PAGE_SIZE = 30;
/** The most the server sends in one answer. */
const MAX_ROWS = 300;

export default function SuperAdminAiIncidentsPage() {
  const isSuperAdmin = useAuth().user?.role === 'SUPER_ADMIN';
  const [toolBlocks, setToolBlocks] = useState<ToolBlock[]>([]);
  const [liftingKey, setLiftingKey] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [incidents, setIncidents] = useState<AiIncident[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<AiIncident | null>(null);
  const [loading, setLoading] = useState(true);
  const [timeHorizon, setTimeHorizon] = useState('24h');
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [activeChannel, setActiveChannel] = useState('ALL');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [listed, setListed] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [telemetry, setTelemetry] = useState<{
    totalIncidents: number;
    p95LatencyMs: number | null;
    degradedToolsCount: number;
    topDegradedTools: Array<{ toolName: string; failureCount: number }>;
    categoryBreakdown: Record<string, number>;
    channelBreakdown: Record<string, number>;
  }>({
    totalIncidents: 0,
    p95LatencyMs: null,
    degradedToolsCount: 0,
    topDegradedTools: [],
    categoryBreakdown: {},
    channelBreakdown: {},
  });
  useEffect(() => setLimit(PAGE_SIZE), [timeHorizon, activeCategory, activeChannel, searchQuery]);

  const fetchIncidents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await incidentsApi(isSuperAdmin).list({
        timeHorizon,
        category: activeCategory !== 'ALL' ? activeCategory : undefined,
        channel: activeChannel !== 'ALL' ? activeChannel : undefined,
        search: searchQuery.trim() || undefined,
        limit: String(limit),
      });
      setFailed(!res?.data?.success);

      if (res?.data?.success) {
        const list: AiIncident[] = res.data.data?.incidents || [];
        setIncidents(list);
        setTelemetry(res.data.data.telemetry);
        setListed(res.data.data.pagination.total);
        setToolBlocks(res.data.data.toolBlocks || []);

        // Keep current selection or select first
        setSelectedIncident((prev) => {
          if (!prev && list.length > 0) return list[0]!;
          if (prev) {
            const found = list.find((i) => i.id === prev.id);
            return found || list[0] || null;
          }
          return null;
        });
      }
    } catch (err) {
      console.error('[AI-INCIDENTS-PAGE] fetch error:', err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, timeHorizon, activeCategory, activeChannel, searchQuery, limit]);

  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  const handleLift = async (block: ToolBlock) => {
    setLiftingKey(`${block.companyId}|${block.toolName}`);
    try {
      const { data } = await incidentsApi(isSuperAdmin).liftBlock(block);
      toast.success(data.message);
      await fetchIncidents();
    } catch (err) {
      toast.error(errorText(err, 'تعذر تشغيل الأداة'));
    } finally {
      setLiftingKey(null);
    }
  };

  // Keyboard navigation (J/K and ArrowUp/ArrowDown like Linear)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['input', 'textarea'].includes((e.target as HTMLElement).tagName.toLowerCase())) {
        return;
      }
      if (incidents.length === 0) return;

      const currentIndex = selectedIncident
        ? incidents.findIndex((i) => i.id === selectedIncident.id)
        : -1;

      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        const nextIndex = currentIndex < incidents.length - 1 ? currentIndex + 1 : 0;
        setSelectedIncident(incidents[nextIndex] || null);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        const prevIndex = currentIndex > 0 ? currentIndex - 1 : incidents.length - 1;
        setSelectedIncident(incidents[prevIndex] || null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [incidents, selectedIncident]);

  return (
    <div className={`flex flex-col ${isSuperAdmin ? "h-[calc(100dvh-10rem)]" : "h-[calc(100vh-64px)]"} w-full overflow-hidden bg-muted dark:bg-muted font-sans`} dir="rtl">
      {/* 2026 SaaS Telemetry Bar (Single Surface Command Header) */}
      <header className="flex flex-wrap items-center justify-between px-5 py-3 border-b border-border dark:border-border bg-white/95 dark:bg-muted backdrop-blur-md z-20">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-destructive/10 dark:bg-destructive/15 border border-destructive/80 dark:border-destructive/40 text-destructive dark:text-destructive shadow-2xs">
            <ShieldAlert className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-foreground dark:text-white tracking-tight">
                أعطال الوكلاء
              </h1>
            </div>
          </div>
        </div>

        {/* Telemetry Metrics & Time Horizon */}
        <div className="flex items-center gap-4 text-xs font-mono">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted dark:bg-muted border border-border dark:border-border">
            <Activity className="h-3.5 w-3.5 text-destructive" />
            <span className="text-slate-500 font-sans">الأعطال:</span>
            <span className="font-bold tabular-nums text-foreground dark:text-white">
              {telemetry.totalIncidents}
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted dark:bg-muted border border-border dark:border-border">
            <Zap className="h-3.5 w-3.5 text-warning" />
            <span className="text-slate-500 font-sans">P95:</span>
            <span className="font-bold tabular-nums text-foreground dark:text-white">
              {telemetry.p95LatencyMs === null ? '—' : `${telemetry.p95LatencyMs}ms`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted dark:bg-muted border border-border dark:border-border">
            <Layers className="h-3.5 w-3.5 text-primary" />
            <span className="text-slate-500 font-sans">أدوات متأثرة:</span>
            <span className="font-bold tabular-nums text-foreground dark:text-white">
              {telemetry.degradedToolsCount}
            </span>
          </div>

          {/* Time Horizon Selector */}
          <div className="flex items-center rounded-lg border border-border dark:border-border bg-white dark:bg-muted p-0.5 shadow-2xs">
            {['1h', '24h', '7d', '30d'].map((hz) => (
              <button
                key={hz}
                type="button"
                onClick={() => setTimeHorizon(hz)}
                className={`px-2.5 py-1 text-[11px] rounded-md font-mono transition-all cursor-pointer ${
                  timeHorizon === hz
                    ? 'bg-foreground text-background font-semibold shadow-2xs'
                    : 'text-slate-600 dark:text-muted-foreground hover:text-foreground dark:hover:text-white'
                }`}
              >
                {hz}
              </button>
            ))}
          </div>
        </div>
      </header>

      {failed && !loading && incidents.length > 0 && (
        <div role="alert" className="border-b border-border bg-destructive/10 px-5 py-2 text-xs text-destructive">
          تعذر تحميل الأعطال، الأرقام المعروضة ممكن تكون قديمة
        </div>
      )}

      {toolBlocks.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none border-b border-border bg-card px-5 py-2 text-xs">
          <span className="shrink-0 font-semibold text-destructive">أدوات موقوفة</span>
          {toolBlocks.map((block) => {
            const key = `${block.companyId}|${block.toolName}`;
            return (
              <span key={key} className="flex shrink-0 items-center gap-2 rounded-lg border border-border/70 px-2 py-1">
                <span className="font-mono" dir="ltr">{block.toolName}</span>
                <span className="text-muted-foreground">{block.companyName}</span>
                {(isSuperAdmin || !block.byPlatform) && (
                  <button
                    type="button"
                    disabled={liftingKey === key}
                    onClick={() => handleLift(block)}
                    className="cursor-pointer font-semibold text-primary transition-transform active:scale-[0.97] disabled:opacity-50"
                  >
                    تشغيل
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {/* Main Split-Pane Surface (60:40 Master-Detail Chassis) */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden bg-white dark:bg-muted">
        {/* Left Master Stream Pane (7 cols ~ 58%) */}
        <div className="md:col-span-6 lg:col-span-7 h-full overflow-hidden min-h-0">
          <IncidentStreamPane
            incidents={incidents}
            selectedId={selectedIncident?.id || null}
            onSelect={(inc) => setSelectedIncident(inc)}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            activeCategory={activeCategory}
            onCategoryChange={setActiveCategory}
            categories={telemetry.categoryBreakdown}
            activeChannel={activeChannel}
            onChannelChange={setActiveChannel}
            channels={telemetry.channelBreakdown}
            onLoadMore={incidents.length < listed && limit < MAX_ROWS ? () => setLimit((n) => n + PAGE_SIZE) : undefined}
            loading={loading}
            failed={failed}
            onRefresh={fetchIncidents}
          />
        </div>

        {/* Right Detail Trace Inspector (5 cols ~ 42%) */}
        <div className="md:col-span-6 lg:col-span-5 h-full overflow-hidden min-h-0">
          <IncidentTraceInspector
            key={selectedIncident?.id}
            incident={selectedIncident}
            isSuperAdmin={isSuperAdmin}
            onRefresh={fetchIncidents}
          />
        </div>
      </div>
    </div>
  );
}
