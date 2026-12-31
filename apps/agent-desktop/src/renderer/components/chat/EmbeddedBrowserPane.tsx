import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  ExternalLink,
  Globe,
  Hand,
  Loader2,
  MapPin,
  Play,
  Plus,
  RotateCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BrowserAgentActivityPayload } from '@shared/contract';
import { Tip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';

export interface BrowserAttachmentPayload {
  note: string;
  url: string;
  title: string;
  screenshotDataUrl?: string;
}

export interface EmbeddedBrowserPaneProps {
  serverUrl?: string;
  onAttachToChat: (payload: BrowserAttachmentPayload) => void;
}

interface WebviewHandle extends HTMLElement {
  src: string;
  partition: string;
  canGoBack?: () => boolean;
  canGoForward?: () => boolean;
  goBack?: () => void;
  goForward?: () => void;
  reload?: () => void;
  stop?: () => void;
  loadURL?: (url: string) => Promise<void>;
  getURL?: () => string;
  getTitle?: () => string;
  getWebContentsId?: () => number;
}

interface PinDraft {
  x: number;
  y: number;
  note: string;
}

const BOOKMARKS = [
  { label: 'MaxP', url: 'https://maxp.online' },
  { label: 'Meta Ads', url: 'https://adsmanager.facebook.com' },
  { label: 'Amazon Seller', url: 'https://sellercentral.amazon.eg' },
  { label: 'TikTok Ads', url: 'https://ads.tiktok.com' },
];

const PROFILES_STORAGE_KEY = 'agent-studio:browser-profiles:v1';

function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function loadSavedProfiles(): string[] {
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(parsed)) {
      const clean = parsed.map((p) => String(p).trim()).filter(Boolean);
      return clean.length ? [...new Set(['default', ...clean])] : ['default'];
    }
  } catch {
    // ignore
  }
  return ['default'];
}

/**
 * In-app live Chromium `<webview>` pane with per-client cookie isolation (`persist:maxp-<scope>-<profile>`),
 * direct user Take Over, and Hermes-inspired **Annotate & Pin** (click any element on the live page,
 * write a note, capture a cropped screenshot, and send straight to the active agent chat).
 */
export const EmbeddedBrowserPane: React.FC<EmbeddedBrowserPaneProps> = ({
  serverUrl = 'https://maxp.online',
  onAttachToChat,
}) => {
  const [profiles, setProfiles] = useState<string[]>(loadSavedProfiles);
  const [profileId, setProfileId] = useState<string>('default');
  const [addingProfile, setAddingProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [partition, setPartition] = useState<string | null>(null);
  const [partitionError, setPartitionError] = useState<string | null>(null);

  const [url, setUrl] = useState<string>(serverUrl);
  const [address, setAddress] = useState<string>(serverUrl);
  const [pageTitle, setPageTitle] = useState<string>('المتصفح الحي');
  const [loading, setLoading] = useState(false);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);

  const [annotateMode, setAnnotateMode] = useState(false);
  const [pinDraft, setPinDraft] = useState<PinDraft | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [agentActivity, setAgentActivity] = useState<BrowserAgentActivityPayload | null>(null);
  const [userTookOver, setUserTookOver] = useState(false);

  const webviewRef = useRef<WebviewHandle | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    setPartitionError(null);
    const getPart = window.electronAPI?.browser?.getEmbedPartition;
    if (!getPart) {
      setPartition(null);
      setPartitionError('المتصفح المدمج يعمل داخل تطبيق سطح المكتب فقط');
      return;
    }
    void getPart(profileId)
      .then((res) => {
        if (!alive) return;
        if (res.success) setPartition(res.partition);
        else setPartitionError(res.error || 'تعذر تهيئة جلسة المتصفح المعزولة');
      })
      .catch(() => {
        if (alive) setPartitionError('تعذر تهيئة جلسة المتصفح المعزولة');
      });
    return () => {
      alive = false;
    };
  }, [profileId]);

  useEffect(() => {
    const el = webviewRef.current;
    if (!el || !partition) return;

    const syncNav = () => {
      try {
        setCanBack(Boolean(el.canGoBack?.()));
        setCanForward(Boolean(el.canGoForward?.()));
        const cur = el.getURL?.();
        if (cur) setAddress(cur);
        const title = el.getTitle?.();
        if (title) setPageTitle(title);
      } catch {
        // guest not ready yet
      }
    };
    const onStart = () => setLoading(true);
    const onStop = () => {
      setLoading(false);
      syncNav();
    };
    const onTitle = (e: Event) => {
      const detail = e as CustomEvent & { title?: string };
      if (detail.title) setPageTitle(detail.title);
    };

    const onDomReady = () => {
      try {
        const id = el.getWebContentsId?.();
        if (typeof id === 'number') void window.electronAPI?.browser?.registerEmbedGuest?.(profileId, id);
      } catch {
        // ignore
      }
      syncNav();
    };

    el.addEventListener('dom-ready', onDomReady);
    el.addEventListener('did-start-loading', onStart);
    el.addEventListener('did-stop-loading', onStop);
    el.addEventListener('did-navigate', syncNav);
    el.addEventListener('did-navigate-in-page', syncNav);
    el.addEventListener('page-title-updated', onTitle);

    return () => {
      void window.electronAPI?.browser?.registerEmbedGuest?.(profileId, null);
      el.removeEventListener('dom-ready', onDomReady);
      el.removeEventListener('did-start-loading', onStart);
      el.removeEventListener('did-stop-loading', onStop);
      el.removeEventListener('did-navigate', syncNav);
      el.removeEventListener('did-navigate-in-page', syncNav);
      el.removeEventListener('page-title-updated', onTitle);
    };
  }, [partition, profileId]);

  useEffect(() => {
    const off = window.electronAPI?.browser?.onAgentActivity?.((payload) => {
      if (payload.profileId !== profileId) return;
      setAgentActivity(payload.state === 'idle' ? null : payload);
      setUserTookOver(payload.state === 'paused_for_user');
    });
    return () => off?.();
  }, [profileId]);

  const toggleTakeover = async () => {
    const next = !userTookOver;
    setUserTookOver(next);
    await window.electronAPI?.browser?.setTakeover?.(profileId, next);
    toast.info(next ? 'تم تسليم التحكم لك — أوقفنا خطوات الوكيل مؤقتًا' : 'أُعيد التحكم للوكيل لاستكمال خطواته');
  };

  useEffect(() => {
    if (pinDraft) requestAnimationFrame(() => pinInputRef.current?.focus());
  }, [pinDraft]);

  const navigate = useCallback((raw: string) => {
    const target = normalizeUrl(raw);
    if (!target) {
      toast.error('أدخل رابطًا صحيحًا يبدأ بـ https://');
      return;
    }
    setUrl(target);
    setAddress(target);
    try {
      void webviewRef.current?.loadURL?.(target);
    } catch {
      // handled by src update
    }
  }, []);

  const capturePage = useCallback(
    async (rect?: { x: number; y: number; width: number; height: number }): Promise<string | undefined> => {
      const captureGuest = window.electronAPI?.browser?.captureGuest;
      const guestId = webviewRef.current?.getWebContentsId?.();
      if (!captureGuest || !guestId) return undefined;
      const res = await captureGuest(guestId, rect).catch(() => null);
      return res?.success ? res.dataUrl : undefined;
    },
    [],
  );

  const sendFullSnapshot = async () => {
    if (capturing) return;
    setCapturing(true);
    try {
      const dataUrl = await capturePage();
      const currentUrl = webviewRef.current?.getURL?.() || address;
      const currentTitle = webviewRef.current?.getTitle?.() || pageTitle;
      onAttachToChat({
        note: `لقطة من الصفحة المفتوحة (${currentTitle})`,
        url: currentUrl,
        title: currentTitle,
        screenshotDataUrl: dataUrl,
      });
      toast.success('تم إرسال لقطة الصفحة للمحادثة');
    } finally {
      setCapturing(false);
    }
  };

  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!annotateMode || !stageRef.current) return;
    const bounds = stageRef.current.getBoundingClientRect();
    const x = Math.round(event.clientX - bounds.left);
    const y = Math.round(event.clientY - bounds.top);
    setPinDraft({ x, y, note: '' });
  };

  const submitPin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pinDraft || capturing) return;
    const noteText = pinDraft.note.trim() || 'راجع هذا الجزء في الصفحة';
    setCapturing(true);
    try {
      const bounds = stageRef.current?.getBoundingClientRect();
      const cropW = Math.min(460, Math.round(bounds?.width ?? 460));
      const cropH = Math.min(320, Math.round(bounds?.height ?? 320));
      const cropX = Math.max(0, Math.round(pinDraft.x - cropW / 2));
      const cropY = Math.max(0, Math.round(pinDraft.y - cropH / 2));
      const screenshotDataUrl = await capturePage({ x: cropX, y: cropY, width: cropW, height: cropH });
      const currentUrl = webviewRef.current?.getURL?.() || address;
      const currentTitle = webviewRef.current?.getTitle?.() || pageTitle;
      onAttachToChat({
        note: noteText,
        url: currentUrl,
        title: currentTitle,
        screenshotDataUrl,
      });
      setPinDraft(null);
      setAnnotateMode(false);
      toast.success('تم إرفاق الملاحظة ولقطة الجزء المحدد في المحادثة');
    } finally {
      setCapturing(false);
    }
  };

  const addProfile = () => {
    const clean = newProfileName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
    if (!clean) return;
    const next = [...new Set([...profiles, clean])];
    setProfiles(next);
    try {
      localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setProfileId(clean);
    setNewProfileName('');
    setAddingProfile(false);
  };

  const popOutWindow = () => {
    const target = webviewRef.current?.getURL?.() || address;
    void bridge().browser?.openProfile(profileId, target);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-frame-stage">
      {/* Client-profile isolation bar & Annotate / Capture / Pop-out controls */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/60 bg-frame-sidebar/70 px-2.5 py-1.5 text-[12px]">
        <span className="inline-flex items-center gap-1 rounded-md bg-petrol-tint px-2 py-0.5 font-medium text-petrol">
          <ShieldCheck className="size-3.5" />
          حساب معزول:
        </span>
        {addingProfile ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addProfile();
            }}
            className="flex items-center gap-1"
          >
            <input
              type="text"
              dir="ltr"
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              placeholder="client-meta"
              aria-label="اسم بروفايل العميل"
              className="h-6 w-28 rounded border border-petrol/40 bg-frame-stage px-1.5 font-mono text-[11px] text-foreground outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="rounded bg-petrol px-2 py-0.5 text-[11px] font-medium text-on-petrol cursor-pointer"
            >
              إضافة
            </button>
            <button
              type="button"
              onClick={() => setAddingProfile(false)}
              aria-label="إلغاء"
              className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-1">
            <select
              aria-label="بروفايل المتصفح المعزول"
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
              dir="ltr"
              className="h-6 rounded-md border border-border/70 bg-frame-stage px-1.5 font-mono text-[11px] text-foreground outline-none cursor-pointer"
            >
              {profiles.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <Tip label="إضافة بروفايل عميل معزول" side="bottom">
              <button
                type="button"
                onClick={() => setAddingProfile(true)}
                aria-label="إضافة بروفايل عميل"
                className="instant-hover inline-flex size-6 items-center justify-center rounded-md border border-border/70 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
              >
                <Plus className="size-3" />
              </button>
            </Tip>
          </div>
        )}

        <div className="ms-auto flex items-center gap-1">
          <Tip label="انقر على أي جزء بالصفحة لإرسال ملاحظة ولقطة للوكيل" side="bottom">
            <button
              type="button"
              onClick={() => {
                setAnnotateMode((v) => !v);
                setPinDraft(null);
              }}
              aria-pressed={annotateMode}
              className={cn(
                'instant-hover inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11.5px] font-medium cursor-pointer',
                annotateMode
                  ? 'border-persimmon bg-persimmon-tint text-persimmon-ink'
                  : 'border-border/70 bg-frame-stage text-foreground hover:border-petrol/40 hover:text-petrol',
              )}
            >
              <MapPin className="size-3.5" />
              <span>{annotateMode ? 'وضع التأشير مفعّل' : 'تأشير للوكيل'}</span>
            </button>
          </Tip>
          <Tip label="إرسال لقطة كاملة للشات" side="bottom">
            <button
              type="button"
              disabled={capturing || !partition}
              onClick={() => void sendFullSnapshot()}
              aria-label="لقطة للشات"
              className="instant-hover inline-flex size-7 items-center justify-center rounded-lg border border-border/70 bg-frame-stage text-muted-foreground hover:text-petrol cursor-pointer disabled:opacity-40"
            >
              {capturing ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
            </button>
          </Tip>
          <Tip label="فصل في نافذة مستقلة" side="bottom">
            <button
              type="button"
              onClick={popOutWindow}
              aria-label="فصل في نافذة مستقلة"
              className="instant-hover inline-flex size-7 items-center justify-center rounded-lg border border-border/70 bg-frame-stage text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ExternalLink className="size-3.5" />
            </button>
          </Tip>
        </div>
      </div>

      {/* Live Agent Drive & Take Over / Hand Back banner */}
      {(agentActivity || userTookOver) && (
        <div
          role="status"
          className={cn(
            'flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-[12px]',
            userTookOver
              ? 'border-persimmon/30 bg-persimmon-tint text-persimmon-ink'
              : 'border-petrol/25 bg-petrol-tint text-petrol',
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 font-medium">
            {userTookOver ? <Hand className="size-3.5 shrink-0" /> : <Loader2 className="size-3.5 shrink-0 animate-spin" />}
            <span className="truncate">
              {userTookOver
                ? 'أنت تتحكم الآن — خطوات الوكيل متوقفة مؤقتًا'
                : `الوكيل يقود الصفحة الآن (${agentActivity?.action ?? 'تصفح'})`}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void toggleTakeover()}
            className={cn(
              'instant-hover inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11.5px] font-semibold cursor-pointer',
              userTookOver
                ? 'bg-petrol text-on-petrol hover:bg-petrol-hover'
                : 'bg-frame-stage text-foreground ring-1 ring-border/70 hover:text-persimmon-ink',
            )}
          >
            {userTookOver ? (
              <>
                <Play className="size-3" />
                <span>كمّل يا وكيل</span>
              </>
            ) : (
              <>
                <Hand className="size-3" />
                <span>استلم التحكم</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Navigation & URL bar */}
      <div className="flex shrink-0 items-center gap-1 border-b border-border/60 px-2 py-1.5">
        <button
          type="button"
          disabled={!canBack}
          onClick={() => webviewRef.current?.goBack?.()}
          aria-label="رجوع"
          className="instant-hover inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground disabled:opacity-35 cursor-pointer"
        >
          <ArrowRight className="size-3.5" />
        </button>
        <button
          type="button"
          disabled={!canForward}
          onClick={() => webviewRef.current?.goForward?.()}
          aria-label="تقدّم"
          className="instant-hover inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground disabled:opacity-35 cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() => (loading ? webviewRef.current?.stop?.() : webviewRef.current?.reload?.())}
          aria-label={loading ? 'إيقاف التحميل' : 'إعادة تحميل'}
          className="instant-hover inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          {loading ? <X className="size-3.5" /> : <RotateCw className="size-3.5" />}
        </button>
        <form
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border/70 bg-frame-sidebar/70 px-2 py-1 focus-within:border-petrol/50"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(address);
          }}
        >
          <Globe className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            type="text"
            dir="ltr"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            aria-label="عنوان الصفحة"
            className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-foreground outline-none"
          />
        </form>
      </div>

      {/* Quick merchant bookmarks */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border/50 px-2.5 py-1 text-[11px]">
        {BOOKMARKS.map((bm) => (
          <button
            key={bm.url}
            type="button"
            onClick={() => navigate(bm.url)}
            className="instant-hover shrink-0 rounded-md px-2 py-0.5 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            {bm.label}
          </button>
        ))}
      </div>

      {/* Live WebView Stage + Annotate & Pin Overlay */}
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden bg-frame-sidebar/40">
        {partitionError ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
            <Globe className="size-8 opacity-40" />
            <p>{partitionError}</p>
          </div>
        ) : !partition ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-petrol" />
            <span>جارٍ تجهيز جلسة المتصفح المعزولة…</span>
          </div>
        ) : (
          <>
            {React.createElement('webview', {
              key: partition,
              ref: webviewRef,
              src: url,
              partition,
              allowpopups: 'false',
              className: 'h-full w-full border-0',
            })}
            {annotateMode && (
              <div
                role="region"
                aria-label="طبقة التأشير على الصفحة"
                onClick={handleOverlayClick}
                className="absolute inset-0 z-20 cursor-crosshair bg-petrol/5"
              >
                <div className="pointer-events-none absolute inset-x-3 top-2.5 flex justify-center">
                  <span className="surface-elevated rounded-full px-3 py-1 text-[12px] font-medium text-foreground">
                    انقر على أي مكان في الصفحة لوضع دبوس وإرسال ملاحظة للوكيل
                  </span>
                </div>
                {pinDraft && (
                  <>
                    <span
                      aria-hidden="true"
                      style={{
                        insetInlineStart: `${Math.max(12, pinDraft.x - 10)}px`,
                        insetBlockStart: `${Math.max(12, pinDraft.y - 10)}px`,
                      }}
                      className="pointer-events-none absolute flex size-5 items-center justify-center rounded-full bg-persimmon text-[11px] font-bold text-on-persimmon shadow-md ring-2 ring-frame-stage"
                    >
                      1
                    </span>
                    <form
                      onClick={(e) => e.stopPropagation()}
                      onSubmit={(e) => void submitPin(e)}
                      style={{
                        insetInlineStart: `${Math.max(12, Math.min(pinDraft.x - 120, (stageRef.current?.clientWidth ?? 360) - 276))}px`,
                        insetBlockStart: `${Math.max(48, Math.min(pinDraft.y + 16, (stageRef.current?.clientHeight ?? 400) - 64))}px`,
                      }}
                      className="surface-elevated absolute z-30 flex h-10 w-[264px] items-center gap-1 rounded-full pe-1 ps-3.5"
                    >
                      <input
                        ref={pinInputRef}
                        type="text"
                        value={pinDraft.note}
                        onChange={(e) => setPinDraft((prev) => (prev ? { ...prev, note: e.target.value } : null))}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setPinDraft(null);
                        }}
                        placeholder="اكتب ملاحظتك للوكيل…"
                        aria-label="ملاحظة الدبوس"
                        className="min-w-0 flex-1 bg-transparent text-[12.5px] text-foreground outline-none placeholder:text-muted-foreground"
                      />
                      <button
                        type="submit"
                        disabled={capturing}
                        aria-label="إرسال الملاحظة للشات"
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-petrol text-on-petrol hover:bg-petrol-hover cursor-pointer disabled:opacity-50"
                      >
                        {capturing ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowUp className="size-4" />}
                      </button>
                    </form>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
