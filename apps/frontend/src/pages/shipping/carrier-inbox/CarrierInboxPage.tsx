import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline';
import { carrierInboxApi } from './api';
import { useCarrierThreads } from './hooks/useCarrierThreads';
import { useCarrierThreadDetail } from './hooks/useCarrierThreadDetail';
import { useCarrierSettings } from './hooks/useCarrierSettings';
import { useCarrierInboxRealtime, type CarrierInboxEvent } from './hooks/useCarrierInboxRealtime';
import { InboxToolbar } from './components/InboxToolbar';
import { ThreadList } from './components/ThreadList';
import { ThreadPanel } from './components/ThreadPanel';
import { AgentSettingsDialog } from './components/AgentSettingsDialog';

export const CarrierInboxPage: React.FC = () => {
  const threadsState = useCarrierThreads();
  const detail = useCarrierThreadDetail();
  const settingsState = useCarrierSettings();

  const [syncing, setSyncing] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [runningAutonomous, setRunningAutonomous] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const selectedId = detail.threadId;
  const unreadTotal = useMemo(
    () => threadsState.threads.reduce((total, thread) => total + (thread.unreadCount || 0), 0),
    [threadsState.threads],
  );

  const handleSelect = useCallback(
    (threadId: string) => {
      detail.open(threadId);
      threadsState.markThreadRead(threadId);
      carrierInboxApi.markRead(threadId).catch(() => undefined);
    },
    [detail, threadsState],
  );

  const handleBack = useCallback(() => detail.close(), [detail]);

  const handleRealtime = useCallback(
    (payload: CarrierInboxEvent) => {
      void threadsState.refresh();
      if (payload?.threadId && payload.threadId === detail.threadId) {
        void detail.refresh();
        carrierInboxApi.markRead(payload.threadId).catch(() => undefined);
        threadsState.markThreadRead(payload.threadId);
      }
    },
    [threadsState, detail],
  );

  const { connected } = useCarrierInboxRealtime(handleRealtime);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await carrierInboxApi.sync({});
      const fresh = result.newMessagesCount ?? result.totalNewMessages ?? 0;
      if (fresh > 0) toast.success(`تمت المزامنة · ${fresh} رسالة جديدة`);
      else toast.success('تمت المزامنة · لا توجد رسائل جديدة');
      await threadsState.refresh();
      await detail.refresh();
    } catch (syncError) {
      toast.error(syncError instanceof Error ? syncError.message : 'فشلت المزامنة');
    } finally {
      setSyncing(false);
    }
  }, [threadsState, detail]);

  const handleDiscover = useCallback(async () => {
    setDiscovering(true);
    try {
      const result = await carrierInboxApi.sync({ discover: true });
      if (result.success === false) {
        toast.error('شركة الشحن لا تدعم جلب التذاكر تلقائياً');
      } else {
        toast.success(
          result.created
            ? `تم جلب ${result.created} تذكرة جديدة من ${result.scanned ?? result.created}`
            : 'لا توجد تذاكر جديدة لدى شركة الشحن',
        );
        await threadsState.reload();
      }
    } catch (discoverError) {
      toast.error(
        discoverError instanceof Error ? discoverError.message : 'تعذر جلب تذاكر شركة الشحن',
      );
    } finally {
      setDiscovering(false);
    }
  }, [threadsState]);

  const handleCloseThread = useCallback(async () => {
    const closed = await detail.closeThread();
    if (closed && detail.threadId) {
      threadsState.applyThreadUpdate(detail.threadId, { status: 'CLOSED' });
      await threadsState.refresh();
    }
  }, [detail, threadsState]);

  const handleSendReply = useCallback(
    async (text: string) => {
      const sent = await detail.sendReply(text);
      if (sent && detail.threadId) {
        threadsState.applyThreadUpdate(detail.threadId, { status: 'RESOLVED', unreadCount: 0 });
        await threadsState.refresh();
      }
      return sent;
    },
    [detail, threadsState],
  );

  const handleOpenSettings = useCallback(() => {
    setSettingsOpen(true);
    void settingsState.load();
  }, [settingsState]);

  const handleRunAutonomous = useCallback(async () => {
    setRunningAutonomous(true);
    try {
      const res = await carrierInboxApi.runAutonomous({ discover: true });
      if (res.skipped) {
        toast.info('لا توجد مهام جديدة معلّقة حالياً أو الوكيل متوقف.');
      } else if (res.success) {
        const p = res.processed || { returns: 0, shipmentConversations: 0, tickets: 0 };
        toast.success(
          `نفّذت ${res.agentName || 'وكيل الدعم'}: ${p.returns} مرتجع · ${p.shipmentConversations} محادثة شحنة · ${p.tickets} تذكرة`,
        );
        await threadsState.reload();
        await detail.refresh();
      } else {
        toast.error('تعذر تشغيل الوكيل التلقائي');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'تعذر تشغيل الوكيل التلقائي');
    } finally {
      setRunningAutonomous(false);
    }
  }, [threadsState, detail]);

  return (
    <div className="mx-auto w-full max-w-[1600px] p-2.5 sm:p-4">
      <section
        data-testid="carrier-inbox"
        className="flex h-[calc(100dvh-132px)] min-h-[520px] flex-col overflow-hidden rounded-xl border border-border/70 bg-card md:h-[calc(100dvh-168px)]"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border/70 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <ChatBubbleLeftRightIcon className="size-5 stroke-[1.5] text-primary" aria-hidden="true" />
            <h1 className="truncate text-sm font-bold text-foreground sm:text-base">
              محادثات شركات الشحن
            </h1>
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
              {threadsState.total}
            </span>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 text-[10px] ${connected ? 'text-success' : 'text-muted-foreground'}`}
            title={connected ? 'التحديث المباشر مفعّل' : 'التحديث المباشر غير متصل'}
          >
            <span
              className={`size-1.5 rounded-full ${connected ? 'bg-success' : 'bg-muted-foreground/50'}`}
              aria-hidden="true"
            />
            {connected ? 'مباشر' : 'غير متصل'}
          </span>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside
            className={`min-h-0 w-full flex-col border-border/70 md:flex md:w-[336px] md:border-e lg:w-[380px] ${
              selectedId ? 'hidden md:flex' : 'flex'
            }`}
          >
            <InboxToolbar
              filters={threadsState.filters}
              onChange={threadsState.setFilters}
              providers={threadsState.providers}
              unreadTotal={unreadTotal}
              syncing={syncing}
              discovering={discovering}
              onSync={() => void handleSync()}
              onDiscover={() => void handleDiscover()}
              onOpenSettings={handleOpenSettings}
            />

            <ThreadList
              threads={threadsState.threads}
              activeId={selectedId}
              loading={threadsState.loading}
              loadingMore={threadsState.loadingMore}
              hasMore={threadsState.hasMore}
              error={threadsState.error}
              onSelect={handleSelect}
              onLoadMore={() => void threadsState.loadMore()}
              onRetry={() => void threadsState.reload()}
            />
          </aside>

          <div className={`min-h-0 flex-1 flex-col ${selectedId ? 'flex' : 'hidden md:flex'}`}>
            <ThreadPanel
              thread={detail.thread}
              capabilities={detail.capabilities}
              loading={detail.loading}
              error={detail.error}
              sending={detail.sending}
              closing={detail.closing}
              onBack={handleBack}
              onRetry={detail.retry}
              onCloseThread={() => void handleCloseThread()}
              onSend={handleSendReply}
            />
          </div>
        </div>
      </section>

      <AgentSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={settingsState.settings}
        agents={settingsState.agents}
        loading={settingsState.loading}
        saving={settingsState.saving}
        runningNow={runningAutonomous}
        onSave={settingsState.save}
        onRunNow={handleRunAutonomous}
      />
    </div>
  );
};

export default CarrierInboxPage;
