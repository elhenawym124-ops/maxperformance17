import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CalendarClock,
  Download,
  FolderOpen,
  Hand,
  KeyRound,
  Loader2,
  Play,
  Repeat,
  Send,
  Square,
  Star,
  X,
} from 'lucide-react';
import type {
  BrowserBookmark,
  BrowserDownloadRecord,
  BrowserRecordingState,
  RecordedBrowserStep,
  SavedBrowserMacro,
} from '@shared/contract';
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
  macros: SavedBrowserMacro[];
  macrosOpen: boolean;
  onToggleMacros: () => void;
  runningMacroId: string | null;
  recording: BrowserRecordingState;
  loginRequired: boolean;
  loginReason: string | null;
  matchedVaultLabel?: string | null;
  fillingVault?: boolean;
  userTookOver?: boolean;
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
  onSaveMacro: (name: string) => Promise<boolean> | boolean | void;
  onRunMacro: (macro: SavedBrowserMacro) => void;
  onSendMacroToAgent: (macro: SavedBrowserMacro) => void;
  onDeleteMacro: (macroId: string) => void;
  onVaultAutofill?: () => void;
  onToggleTakeover?: () => void;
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
  macros,
  macrosOpen,
  onToggleMacros,
  runningMacroId,
  recording,
  loginRequired,
  loginReason,
  matchedVaultLabel,
  fillingVault,
  userTookOver,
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
  onSaveMacro,
  onRunMacro,
  onSendMacroToAgent,
  onDeleteMacro,
  onVaultAutofill,
  onToggleTakeover,
}) => {
  const [savingMacro, setSavingMacro] = useState(false);
  const [macroNameDraft, setMacroNameDraft] = useState('');

  const normalizedCurrent = currentUrl.replace(/\/+$/, '');
  const matchedBookmark = bookmarks.find((b) => b.url.replace(/\/+$/, '') === normalizedCurrent) || null;
  const savedUrls = new Set(bookmarks.map((b) => b.url.replace(/\/+$/, '')));

  const submitSaveMacro = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = macroNameDraft.trim();
    if (!clean) return;
    const ok = await onSaveMacro(clean);
    if (ok !== false) {
      setMacroNameDraft('');
      setSavingMacro(false);
    }
  };

  return (
    <>
      {/* Per-profile bookmarks + Saved Macros + Downloads toggle + Live status */}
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

        <div className="flex shrink-0 items-center gap-1.5">
          {macros.length > 0 && (
            <button
              type="button"
              onClick={onToggleMacros}
              aria-label="الروتينات المحفوظة للجلسة"
              aria-expanded={macrosOpen}
              className={cn(
                'instant-hover inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-medium cursor-pointer',
                macrosOpen
                  ? 'border-petrol/50 bg-petrol-tint text-petrol'
                  : 'border-border/70 bg-frame-stage text-foreground hover:border-petrol/40',
              )}
            >
              <Repeat className="size-3 text-petrol" />
              <span>الروتينات</span>
              <span className="font-mono tabular-nums">({macros.length})</span>
            </button>
          )}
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

      {/* Session Login Expiry Detector Banner */}
      {loginRequired && (
        <div
          role="alert"
          aria-label="تنبيه انتهاء جلسة الدخول"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-persimmon/30 bg-persimmon-tint/70 px-2.5 py-1.5 text-[11.5px] text-persimmon-ink"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <AlertTriangle className="size-3.5 shrink-0 text-persimmon" />
            <span className="font-medium">انتهت جلسة الدخول — سجّل الدخول للمتابعة</span>
            {loginReason && (
              <span dir="ltr" className="hidden rounded bg-frame-stage/70 px-1.5 py-0.5 font-mono text-[10px] sm:inline">
                {loginReason}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {matchedVaultLabel && onVaultAutofill && (
              <button
                type="button"
                disabled={fillingVault}
                onClick={onVaultAutofill}
                className="instant-hover inline-flex h-6 items-center gap-1 rounded-md bg-petrol px-2 text-[11px] font-medium text-on-petrol hover:bg-petrol-hover disabled:opacity-50 cursor-pointer"
              >
                {fillingVault ? <Loader2 className="size-3 animate-spin" /> : <KeyRound className="size-3" />}
                <span>ملء من الخزنة</span>
              </button>
            )}
            {onToggleTakeover && (
              <button
                type="button"
                onClick={onToggleTakeover}
                className="instant-hover inline-flex h-6 items-center gap-1 rounded-md border border-persimmon/40 bg-frame-stage px-2 text-[11px] font-medium text-persimmon-ink hover:bg-persimmon-tint cursor-pointer"
              >
                {userTookOver ? <Play className="size-3" /> : <Hand className="size-3" />}
                <span>{userTookOver ? 'كمّل يا وكيل' : 'استلم التحكم'}</span>
              </button>
            )}
          </div>
        </div>
      )}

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
            {recording.steps.length > 0 && !savingMacro && (
              <span className="hidden max-w-[180px] truncate text-muted-foreground sm:inline">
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
            ) : savingMacro ? (
              <form onSubmit={(e) => void submitSaveMacro(e)} className="flex items-center gap-1">
                <input
                  type="text"
                  value={macroNameDraft}
                  onChange={(e) => setMacroNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setSavingMacro(false);
                  }}
                  placeholder="اسم الروتين (مثلاً: تصدير التقرير)"
                  aria-label="اسم الروتين المحفوظ"
                  className="h-6 w-44 rounded border border-petrol/40 bg-frame-stage px-2 text-[11px] text-foreground outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="instant-hover h-6 rounded-md bg-petrol px-2 text-[11px] font-medium text-on-petrol hover:bg-petrol-hover cursor-pointer"
                >
                  حفظ
                </button>
                <button
                  type="button"
                  onClick={() => setSavingMacro(false)}
                  aria-label="إلغاء حفظ الروتين"
                  className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setSavingMacro(true)}
                  className="instant-hover inline-flex h-6 items-center gap-1 rounded-md border border-petrol/40 bg-frame-stage px-2 text-[11px] font-medium text-petrol hover:bg-petrol-tint cursor-pointer"
                >
                  <BookmarkPlus className="size-3" />
                  <span>حفظ روتين</span>
                </button>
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

      {/* Expandable Saved Macros Library Tray (0-Token Local Replay + Agent Delegation) */}
      {macrosOpen && macros.length > 0 && (
        <div
          aria-label="مكتبة الروتينات المحفوظة"
          className="flex max-h-36 shrink-0 flex-col divide-y divide-border/50 overflow-y-auto border-b border-border/60 bg-frame-sidebar/70 px-2.5 py-1 text-[11px]"
        >
          {macros.map((macro) => {
            const isRunning = runningMacroId === macro.id;
            return (
              <div key={macro.id} className="flex items-center justify-between gap-2 py-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Repeat className="size-3 shrink-0 text-petrol" />
                  <span className="truncate font-medium text-foreground">{macro.name}</span>
                  <span className="shrink-0 rounded bg-frame-stage px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
                    {macro.stepCount} خطوة
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Tip label="تشغيل محلي فوري بدون استهلاك توكنات ذكاء اصطناعي" side="bottom">
                    <button
                      type="button"
                      disabled={!ready || Boolean(runningMacroId)}
                      onClick={() => onRunMacro(macro)}
                      aria-label={`تشغيل روتين ${macro.name}`}
                      className="instant-hover inline-flex items-center gap-1 rounded bg-petrol px-1.5 py-0.5 text-[10.5px] font-medium text-on-petrol hover:bg-petrol-hover disabled:opacity-45 cursor-pointer"
                    >
                      {isRunning ? <Loader2 className="size-2.5 animate-spin" /> : <Play className="size-2.5 fill-current" />}
                      <span>{isRunning ? 'جاري…' : 'تشغيل'}</span>
                    </button>
                  </Tip>
                  <button
                    type="button"
                    onClick={() => onSendMacroToAgent(macro)}
                    className="instant-hover rounded border border-border/70 bg-frame-stage px-1.5 py-0.5 text-[10.5px] font-medium text-foreground hover:border-petrol/40 hover:text-petrol cursor-pointer"
                  >
                    للوكيل
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMacro(macro.id)}
                    aria-label={`حذف روتين ${macro.name}`}
                    className="rounded p-0.5 text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              </div>
            );
          })}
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
