import React from 'react';
import { CalendarClock, Download, FolderOpen, Loader2, Send, Square, Star, X } from 'lucide-react';
import type { BrowserBookmark, BrowserDownloadRecord, BrowserRecordingState, RecordedBrowserStep } from '@shared/contract';
import { Tip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';

const DEFAULT_BOOKMARKS: ReadonlyArray<{ label: string; url: string }> = [
  { label: 'MaxP', url: 'https://maxp.online' },
  { label: 'Meta Ads', url: 'https://adsmanager.facebook.com' },
  { label: 'Amazon Seller', url: 'https://sellercentral.amazon.eg' },
  { label: 'TikTok Ads', url: 'https://ads.tiktok.com' },
];

export interface BrowserProfileExtrasBarProps {
  profileId: string;
  currentUrl: string;
  currentTitle: string;
  ready: boolean;
  bookmarks: BrowserBookmark[];
  downloads: BrowserDownloadRecord[];
  downloadsOpen: boolean;
  onToggleDownloads: () => void;
  recording: BrowserRecordingState;
  killSwitchActive: boolean;
  agentBusy: boolean;
  onNavigate: (url: string) => void;
  onAddBookmark: () => void;
  onRemoveBookmark: (id: string) => void;
  onRevealDownload: (id: string) => void;
  onSendDownloadToAgent: (item: BrowserDownloadRecord) => void;
  onStopRecording: () => void;
  onClearRecording: () => void;
  onSendRecordingToAgent: (mode: 'run' | 'schedule') => void;
}

function summarizeStep(step: RecordedBrowserStep): string {
  if (step.action === 'goto') return `فتح ${step.url || ''}`;
  if (step.action === 'click') return `نقر «${step.label || step.selector || 'عنصر'}»`;
  if (step.action === 'type') return step.redacted ? `حقل حساس (${step.label || '2FA'})` : `كتابة في «${step.label || step.selector || 'حقل'}»`;
  if (step.action === 'select') return `اختيار «${step.value || ''}»`;
  return `مفتاح ${step.key || 'Enter'}`;
}

export const BrowserProfileExtrasBar: React.FC<BrowserProfileExtrasBarProps> = ({
  currentUrl,
  ready,
  bookmarks,
  downloads,
  downloadsOpen,
  onToggleDownloads,
  recording,
  killSwitchActive,
  agentBusy,
  onNavigate,
  onAddBookmark,
  onRemoveBookmark,
  onRevealDownload,
  onSendDownloadToAgent,
  onStopRecording,
  onClearRecording,
  onSendRecordingToAgent,
}) => {
  const normalizedCurrent = currentUrl.replace(/\/+$/, '');
  const matchedBookmark = bookmarks.find((b) => b.url.replace(/\/+$/, '') === normalizedCurrent) || null;
  const savedUrls = new Set(bookmarks.map((b) => b.url.replace(/\/+$/, '')));

  return (
    <>
      {/* Per-profile bookmarks + Downloads toggle + Live status */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/50 px-2.5 py-1 text-[11px]">
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto scrollbar-none">
          <Tip label={matchedBookmark ? 'إزالة الصفحة من مفضلات هذه الجلسة' : 'حفظ الصفحة الحالية في مفضلات هذه الجلسة'} side="bottom">
            <button
              type="button"
              disabled={!ready}
              onClick={() => (matchedBookmark ? onRemoveBookmark(matchedBookmark.id) : onAddBookmark())}
              aria-label={matchedBookmark ? 'إزالة من مفضلات الجلسة' : 'حفظ في مفضلات الجلسة'}
              aria-pressed={Boolean(matchedBookmark)}
              className={cn(
                'instant-hover inline-flex size-5 shrink-0 items-center justify-center rounded-md cursor-pointer disabled:opacity-35',
                matchedBookmark
                  ? 'bg-petrol-tint text-petrol'
                  : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
              )}
            >
              <Star className={cn('size-3', matchedBookmark && 'fill-current')} />
            </button>
          </Tip>

          {bookmarks.map((bm) => (
            <div
              key={bm.id}
              className="group inline-flex shrink-0 items-center gap-0.5 rounded-md bg-petrol-tint/50 ps-2 pe-1 py-0.5 text-petrol"
            >
              <button
                type="button"
                onClick={() => onNavigate(bm.url)}
                className="max-w-[110px] truncate font-medium hover:underline cursor-pointer"
              >
                {bm.label}
              </button>
              <button
                type="button"
                onClick={() => onRemoveBookmark(bm.id)}
                aria-label={`حذف مفضلة ${bm.label}`}
                className="rounded p-0.5 text-petrol/70 opacity-70 hover:text-petrol group-hover:opacity-100 cursor-pointer"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}

          {DEFAULT_BOOKMARKS.filter((d) => !savedUrls.has(d.url.replace(/\/+$/, ''))).map((bm) => (
            <button
              key={bm.url}
              type="button"
              onClick={() => onNavigate(bm.url)}
              className="instant-hover shrink-0 rounded-md px-2 py-0.5 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
            >
              {bm.label}
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {downloads.length > 0 && (
            <button
              type="button"
              onClick={onToggleDownloads}
              aria-label="قائمة تنزيلات الجلسة"
              aria-expanded={downloadsOpen}
              className={cn(
                'instant-hover inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-medium cursor-pointer',
                downloadsOpen
                  ? 'border-petrol/50 bg-petrol-tint text-petrol'
                  : 'border-border/70 bg-frame-stage text-foreground hover:border-petrol/40',
              )}
            >
              <Download className="size-3 text-petrol" />
              <span>التنزيلات</span>
              <span className="font-mono tabular-nums">({downloads.length})</span>
            </button>
          )}
          {killSwitchActive ? (
            <span className="shrink-0 font-semibold text-destructive">Kill Switch مفعل</span>
          ) : agentBusy ? (
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-petrol">
              <Loader2 className="size-3 animate-spin" />
              الوكيل يعمل عبر CDP
            </span>
          ) : null}
        </div>
      </div>

      {/* Live Teach / Record Macro Bar */}
      {(recording.recording || recording.steps.length > 0) && (
        <div
          role="status"
          aria-label="شريط تسجيل خطوات الوكيل"
          className={cn(
            'flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-2.5 py-1.5 text-[11.5px]',
            recording.recording
              ? 'border-destructive/30 bg-destructive/10 text-destructive'
              : 'border-petrol/25 bg-petrol-tint/60 text-foreground',
          )}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {recording.recording && <span className="size-2 shrink-0 animate-pulse rounded-full bg-destructive" />}
            <span className="font-medium">
              {recording.recording
                ? `جاري تسجيل خطواتك (${recording.steps.length})`
                : `تم تسجيل ${recording.steps.length} خطوة للوكيل`}
            </span>
            {recording.steps.length > 0 && (
              <span className="hidden max-w-[200px] truncate text-muted-foreground sm:inline">
                • {summarizeStep(recording.steps[recording.steps.length - 1])}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {recording.recording ? (
              <button
                type="button"
                onClick={onStopRecording}
                className="instant-hover inline-flex h-6 items-center gap-1 rounded-md bg-destructive px-2 text-[11px] font-medium text-destructive-foreground cursor-pointer"
              >
                <Square className="size-2.5 fill-current" />
                <span>إيقاف</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSendRecordingToAgent('run')}
                  className="instant-hover inline-flex h-6 items-center gap-1 rounded-md bg-petrol px-2 text-[11px] font-medium text-on-petrol hover:bg-petrol-hover cursor-pointer"
                >
                  <Send className="size-3" />
                  <span>إرسال للوكيل</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSendRecordingToAgent('schedule')}
                  className="instant-hover inline-flex h-6 items-center gap-1 rounded-md border border-border/70 bg-frame-stage px-2 text-[11px] font-medium text-foreground hover:border-petrol/40 hover:text-petrol cursor-pointer"
                >
                  <CalendarClock className="size-3 text-petrol" />
                  <span>كروتين مجدول</span>
                </button>
                <button
                  type="button"
                  onClick={onClearRecording}
                  aria-label="مسح الخطوات المسجلة"
                  className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Expandable Live Downloads Tray for Active Profile */}
      {downloadsOpen && downloads.length > 0 && (
        <div
          aria-label="تنزيلات الجلسة"
          className="flex max-h-32 shrink-0 flex-col divide-y divide-border/50 overflow-y-auto border-b border-border/60 bg-frame-sidebar/70 px-2.5 py-1 text-[11px]"
        >
          {downloads.slice(0, 6).map((dl) => (
            <div key={dl.id} className="flex items-center justify-between gap-2 py-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <Download className="size-3 shrink-0 text-petrol" />
                <span dir="ltr" className="truncate font-mono text-foreground">
                  {dl.filename}
                </span>
                <span
                  className={cn(
                    'shrink-0 rounded px-1 py-0.5 text-[10px] font-medium',
                    dl.state === 'completed'
                      ? 'bg-petrol-tint text-petrol'
                      : dl.state === 'progressing'
                        ? 'bg-persimmon-tint text-persimmon-ink'
                        : 'bg-destructive/10 text-destructive',
                  )}
                >
                  {dl.state === 'completed' ? 'مكتمل' : dl.state === 'progressing' ? 'جاري' : 'متوقف'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSendDownloadToAgent(dl)}
                  className="instant-hover rounded border border-border/70 bg-frame-stage px-1.5 py-0.5 text-[10.5px] font-medium text-foreground hover:border-petrol/40 hover:text-petrol cursor-pointer"
                >
                  إرسال للوكيل
                </button>
                <Tip label="إظهار الملف في المجلد" side="bottom">
                  <button
                    type="button"
                    onClick={() => onRevealDownload(dl.id)}
                    aria-label={`فتح مجلد ${dl.filename}`}
                    className="instant-hover inline-flex size-5 items-center justify-center rounded border border-border/70 bg-frame-stage text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <FolderOpen className="size-3" />
                  </button>
                </Tip>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
