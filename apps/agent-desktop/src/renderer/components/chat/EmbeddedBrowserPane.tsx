import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Circle,
  Eraser,
  Eye,
  ExternalLink,
  Globe,
  Hand,
  KeyRound,
  Loader2,
  MapPin,
  Network,
  OctagonAlert,
  Play,
  Plus,
  Printer,
  RotateCw,
  ScanSearch,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  BrowserAgentActivityPayload,
  BrowserBatchStep,
  BrowserBookmark,
  BrowserDownloadRecord,
  BrowserRecordingState,
  EmbeddedBrowserState,
  EmbeddedBrowserTabSummary,
  SavedBrowserMacro,
  VaultItemSummary,
} from '@shared/contract';
import { Tip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';
import { BrowserProfileExtrasBar } from './BrowserProfileExtrasBar';

export interface BrowserAttachmentPayload {
  note: string;
  url: string;
  title: string;
  screenshotDataUrl?: string;
}

export interface EmbeddedBrowserPaneProps {
  visible?: boolean;
  serverUrl?: string;
  onAttachToChat: (payload: BrowserAttachmentPayload) => void;
}

interface PinDraft {
  x: number;
  y: number;
  note: string;
}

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
 * In-app live Chromium `WebContentsView` pane (v4.3.0 — zero `<webview>` tag):
 * - Per-client isolated sessions (`persist:maxp-<scope>-<profile>`) with optional per-profile Proxy & clean Chrome UA.
 * - Direct CDP Accessibility Tree `@ref` snapshots (2-5KB semantic tree), Live Takeover/Handback, and instant Kill Switch.
 * - Hermes-inspired **Annotate & Pin** (freezes live frame cleanly over the native view so you can drop a pin & crop).
 */
export const EmbeddedBrowserPane: React.FC<EmbeddedBrowserPaneProps> = ({
  visible = true,
  serverUrl = 'https://maxp.online',
  onAttachToChat,
}) => {
  const [profiles, setProfiles] = useState<string[]>(loadSavedProfiles);
  const [profileId, setProfileId] = useState<string>('default');
  const [addingProfile, setAddingProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');

  const [proxyOpen, setProxyOpen] = useState(false);
  const [proxyDraft, setProxyDraft] = useState('');
  const [activeProxy, setActiveProxy] = useState<string | null>(null);

  const [ready, setReady] = useState(false);
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [address, setAddress] = useState<string>(serverUrl);
  const [pageTitle, setPageTitle] = useState<string>('المتصفح الحي');
  const [loading, setLoading] = useState(false);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [killSwitchActive, setKillSwitchActive] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [tabs, setTabs] = useState<EmbeddedBrowserTabSummary[]>([]);
  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>([]);
  const [downloads, setDownloads] = useState<BrowserDownloadRecord[]>([]);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [macros, setMacros] = useState<SavedBrowserMacro[]>([]);
  const [macrosOpen, setMacrosOpen] = useState(false);
  const [runningMacroId, setRunningMacroId] = useState<string | null>(null);
  const [loginRequired, setLoginRequired] = useState(false);
  const [loginReason, setLoginReason] = useState<string | null>(null);
  const [recording, setRecording] = useState<BrowserRecordingState>({ recording: false, profileId: 'default', steps: [] });
  const [recordedBatch, setRecordedBatch] = useState<Array<Record<string, unknown>>>([]);

  const [agentActivity, setAgentActivity] = useState<BrowserAgentActivityPayload | null>(null);
  const [userTookOver, setUserTookOver] = useState(false);

  const [annotateMode, setAnnotateMode] = useState(false);
  const [frozenFrameUrl, setFrozenFrameUrl] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState<PinDraft | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [modalOverlayOpen, setModalOverlayOpen] = useState(false);
  const [vaultItems, setVaultItems] = useState<VaultItemSummary[]>([]);
  const [fillingVault, setFillingVault] = useState(false);

  useEffect(() => {
    const vaultApi = window.electronAPI?.vault;
    if (!vaultApi?.list) return;
    let alive = true;
    void vaultApi
      .list()
      .then((res) => {
        if (alive && res?.success) setVaultItems(res.items);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [visible]);

  const matchedVaultItem = useMemo(() => {
    if (!address || vaultItems.length === 0) return null;
    try {
      const curHost = new URL(address).hostname.toLowerCase().replace(/^www\./, '');
      return (
        vaultItems.find((item) => {
          try {
            const savedHost = new URL(item.origin).hostname.toLowerCase().replace(/^www\./, '');
            return curHost === savedHost || curHost.endsWith(`.${savedHost}`) || savedHost.endsWith(`.${curHost}`);
          } catch {
            return false;
          }
        }) ?? null
      );
    } catch {
      return null;
    }
  }, [address, vaultItems]);

  const handleVaultAutofill = async () => {
    const api = window.electronAPI?.vault;
    if (!matchedVaultItem || !api) return;
    setFillingVault(true);
    try {
      const res = await api.autofillEmbedded(matchedVaultItem.id);
      if (!res.success) {
        toast.error(res.error || 'تعذر الملء التلقائي من الخزنة');
        return;
      }
      const parts = [
        res.filledIdentifier && 'الحساب',
        res.filledPassword && 'كلمة المرور',
        res.filledTotp && 'رمز 2FA',
      ].filter(Boolean);
      toast.success(
        parts.length
          ? `تم ملء ${parts.join(' و')} لحساب «${res.label}» بأمان`
          : `لم نجد حقول دخول ظاهرة في الصفحة لحساب «${res.label}»`,
      );
    } finally {
      setFillingVault(false);
    }
  };

  const stageRef = useRef<HTMLDivElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const editingAddressRef = useRef(false);

  const applyEmbedState = useCallback((st: EmbeddedBrowserState) => {
    setPageTitle(st.title || 'المتصفح الحي');
    if (!editingAddressRef.current && st.url) setAddress(st.url);
    setLoading(Boolean(st.loading));
    setCanBack(Boolean(st.canBack));
    setCanForward(Boolean(st.canForward));
    setActiveProxy(st.proxyRules ?? null);
    setKillSwitchActive(Boolean(st.killSwitchActive));
    setAgentBusy(Boolean(st.agentBusy));
    if (Array.isArray(st.tabs)) setTabs(st.tabs);
    if (Array.isArray(st.bookmarks)) setBookmarks(st.bookmarks);
    if (Array.isArray(st.downloads)) setDownloads(st.downloads);
    if (Array.isArray(st.macros)) setMacros(st.macros);
    if (st.recording) setRecording(st.recording);
    setLoginRequired(Boolean(st.loginRequired));
    setLoginReason(st.loginReason ?? null);
  }, []);

  // Attach native WebContentsView for the selected isolated profile
  useEffect(() => {
    let alive = true;
    setEmbedError(null);
    const api = window.electronAPI?.browser;
    if (!api?.embedAttach) {
      setReady(false);
      setEmbedError('المتصفح المدمج يعمل داخل تطبيق سطح المكتب فقط');
      return;
    }

    const unsub = api.onEmbedState?.((st) => {
      if (alive && st.profileId === profileId) applyEmbedState(st);
    });

    void api
      .embedAttach(profileId, serverUrl)
      .then((res) => {
        if (!alive) return;
        if (res.success && res.state) {
          setReady(true);
          applyEmbedState(res.state);
          setProxyDraft(res.state.proxyRules || '');
        } else {
          setReady(false);
          setEmbedError(!res.success ? res.error : 'تعذر تهيئة جلسة المتصفح المعزولة');
        }
      })
      .catch(() => {
        if (alive) {
          setReady(false);
          setEmbedError('تعذر تهيئة جلسة المتصفح المعزولة');
        }
      });

    return () => {
      alive = false;
      unsub?.();
    };
  }, [profileId, serverUrl, applyEmbedState]);

  // Listen for Live Agent Drive & Takeover events for the active profile
  useEffect(() => {
    const off = window.electronAPI?.browser?.onAgentActivity?.((payload) => {
      if (payload.profileId !== profileId) return;
      setAgentActivity(payload.state === 'idle' ? null : payload);
      setUserTookOver(payload.state === 'paused_for_user');
    });
    return () => off?.();
  }, [profileId]);

  // Detach WebContentsView cleanly when pane unmounts
  useEffect(() => {
    return () => {
      void window.electronAPI?.browser?.embedDetach?.();
    };
  }, []);

  // Sync pixel-exact native WebContentsView bounds with stage container
  useEffect(() => {
    const setBounds = window.electronAPI?.browser?.embedSetBounds;
    if (!setBounds || !ready) return;

    const pushBounds = () => {
      const el = stageRef.current;
      if (!el || !visible) {
        void setBounds({ x: 0, y: 0, width: 0, height: 0, visible: false });
        return;
      }
      const rect = el.getBoundingClientRect();
      void setBounds({
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        visible: rect.width > 32 && rect.height > 32,
      });
    };

    pushBounds();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(pushBounds) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    window.addEventListener('resize', pushBounds);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', pushBounds);
    };
  }, [ready, visible, proxyOpen, agentActivity, userTookOver, tabs.length, downloadsOpen, downloads.length, macrosOpen, macros.length, loginRequired, recording.recording, recording.steps.length]);

  // Detect any open app dialog/modal so native WebContentsView never covers popups
  useEffect(() => {
    if (!ready) return;
    const checkModals = () => {
      const hasDialog = Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
      setModalOverlayOpen((prev) => (prev === hasDialog ? prev : hasDialog));
    };
    checkModals();
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(checkModals) : null;
    mo?.observe(document.body, { childList: true, subtree: true });
    return () => mo?.disconnect();
  }, [ready]);

  // Pause native WebContentsView cleanly during Annotate mode or open app dialogs
  useEffect(() => {
    if (!ready) return;
    const hideNative = annotateMode || modalOverlayOpen || !visible;
    void window.electronAPI?.browser?.embedSetOverlayHidden?.(hideNative);
  }, [ready, annotateMode, modalOverlayOpen, visible]);

  useEffect(() => {
    if (pinDraft) requestAnimationFrame(() => pinInputRef.current?.focus());
  }, [pinDraft]);

  const toggleTakeover = async () => {
    const next = !userTookOver;
    setUserTookOver(next);
    await window.electronAPI?.browser?.setTakeover?.(profileId, next);
    toast.info(next ? 'تم تسليم التحكم لك — أوقفنا خطوات الوكيل مؤقتًا' : 'أُعيد التحكم للوكيل لاستكمال خطواته');
  };

  const navigate = useCallback((raw: string) => {
    const target = normalizeUrl(raw);
    if (!target) {
      toast.error('أدخل رابطًا صحيحًا يبدأ بـ https://');
      return;
    }
    setAddress(target);
    void window.electronAPI?.browser?.embedNavigate?.(target).then((res) => {
      if (res && !res.success && res.error) toast.error(res.error);
    });
  }, []);

  const capturePage = useCallback(
    async (rect?: { x: number; y: number; width: number; height: number }): Promise<{ dataUrl?: string; url?: string; title?: string }> => {
      const capture = window.electronAPI?.browser?.embedCapture;
      if (!capture) return {};
      const res = await capture(rect).catch(() => null);
      return res?.success ? { dataUrl: res.dataUrl, url: res.url, title: res.title } : {};
    },
    [],
  );

  const sendSemanticSnapshot = async () => {
    const snapFn = window.electronAPI?.browser?.embedSnapshot;
    if (!snapFn || capturing) return;
    setCapturing(true);
    try {
      const res = await snapFn({ maxChars: 6500 });
      if (!res.success || !res.snapshot) {
        toast.error(!res.success ? res.error : 'تعذر التقاط الشجرة الدلالية');
        return;
      }
      const s = res.snapshot;
      onAttachToChat({
        note: `شجرة وصول دلالية (${s.refCount} عنصر @ref • ${(s.treeText.length / 1024).toFixed(1)}KB):\n\`\`\`\n${s.treeText}\n\`\`\``,
        url: s.url || address,
        title: s.title || pageTitle,
      });
      toast.success(`تم إرسال ${s.refCount} عنصر (@ref) للمحادثة`);
    } finally {
      setCapturing(false);
    }
  };

  const sendFullSnapshot = async () => {
    if (capturing) return;
    setCapturing(true);
    try {
      const cap = await capturePage();
      onAttachToChat({
        note: `لقطة من الصفحة المفتوحة (${cap.title || pageTitle})`,
        url: cap.url || address,
        title: cap.title || pageTitle,
        screenshotDataUrl: cap.dataUrl,
      });
      toast.success('تم إرسال لقطة الصفحة للمحادثة');
    } finally {
      setCapturing(false);
    }
  };

  const toggleAnnotateMode = async () => {
    if (annotateMode) {
      setAnnotateMode(false);
      setPinDraft(null);
      setFrozenFrameUrl(null);
      return;
    }
    setCapturing(true);
    try {
      const cap = await capturePage();
      setFrozenFrameUrl(cap.dataUrl ?? null);
      setAnnotateMode(true);
      setPinDraft(null);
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
      const cap = await capturePage({ x: cropX, y: cropY, width: cropW, height: cropH });
      onAttachToChat({
        note: noteText,
        url: cap.url || address,
        title: cap.title || pageTitle,
        screenshotDataUrl: cap.dataUrl ?? frozenFrameUrl ?? undefined,
      });
      setPinDraft(null);
      setAnnotateMode(false);
      setFrozenFrameUrl(null);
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

  const saveProfileProxy = async (event: React.FormEvent) => {
    event.preventDefault();
    const setProxy = window.electronAPI?.browser?.setProfileProxy;
    if (!setProxy) return;
    const res = await setProxy(profileId, proxyDraft.trim() || null);
    if (res.success) {
      setActiveProxy(res.proxyRules);
      setProxyOpen(false);
      toast.success(res.proxyRules ? 'تم تفعيل Proxy الجلسة' : 'تم إلغاء Proxy الجلسة');
    } else {
      toast.error(res.error || 'تعذر حفظ إعدادات الـ Proxy');
    }
  };

  const clearCurrentProfile = async () => {
    const clearFn = window.electronAPI?.browser?.clearProfileData;
    if (!clearFn) return;
    const res = await clearFn(profileId);
    if (res.success) toast.success(`تم مسح كوكيز وبيانات جلسة «${profileId}»`);
    else toast.error(res.error || 'تعذر مسح بيانات الجلسة');
  };

  const toggleKillSwitch = async () => {
    const ks = window.electronAPI?.browser?.setKillSwitch;
    if (!ks) return;
    const res = await ks(!killSwitchActive);
    if (res.success) {
      setKillSwitchActive(res.killSwitchActive);
      toast[res.killSwitchActive ? 'warning' : 'success'](
        res.killSwitchActive ? 'تم إيقاف أوامر الإيجنت على المتصفح فوراً' : 'تمت إعادة تفعيل أوامر المتصفح',
      );
    }
  };

  const openNewTab = async () => {
    const fn = window.electronAPI?.browser?.embedNewTab;
    if (!fn) return;
    const res = await fn(serverUrl);
    if (res.success && res.state) applyEmbedState(res.state);
    else if (!res.success && res.error) toast.error(res.error);
  };

  const switchTab = async (tabId: string) => {
    const fn = window.electronAPI?.browser?.embedActivateTab;
    if (!fn) return;
    const res = await fn(tabId);
    if (res.success && res.state) applyEmbedState(res.state);
  };

  const removeTab = async (tabId: string) => {
    const fn = window.electronAPI?.browser?.embedCloseTab;
    if (!fn) return;
    const res = await fn(tabId);
    if (res.success && res.state) applyEmbedState(res.state);
  };

  const popOutWindow = () => {
    void bridge().browser?.openProfile(profileId, address);
  };

  /**
   * Agent-Reach-inspired Read-Only Competitor Scan: reads the current page (or Cloudflare-gated
   * competitor store/social profile) strictly read-only from the merchant's own local browser.
   */
  const runCompetitorReadOnlyScan = async () => {
    if (!ready || capturing) return;
    setCapturing(true);
    try {
      const snapFn = window.electronAPI?.browser?.embedSnapshot;
      const snapRes = snapFn ? await snapFn({ maxChars: 4500 }) : null;
      const treeExcerpt =
        snapRes && snapRes.success && snapRes.snapshot?.treeText
          ? snapRes.snapshot.treeText.slice(0, 3500)
          : '';
      const prompt = [
        `[مسح منافس — وضع القراءة فقط (Read-Only) من المتصفح المحلي]`,
        `الصفحة: ${pageTitle || address} (${address})`,
        `القواعد الصارمة: قراءة وتحليل فقط بدون أي نقر تفاعلي أو إعجاب أو تعليق، ولا تخمّن أي سعر أو رقم غير ظاهر في الصفحة.`,
        `استخرج: (1) المنتجات والأسعار والعملة الظاهرة، (2) العروض والخصومات أو نقاط القوة، (3) أي مؤشرات مهمة للمقارنة مع متجرنا.`,
        treeExcerpt ? `\nمقتطف شجرة الصفحة (@ref):\n\`\`\`\n${treeExcerpt}\n\`\`\`` : '',
      ]
        .filter(Boolean)
        .join('\n');
      onAttachToChat({ note: prompt, url: address, title: pageTitle || address });
      toast.success('تم تجهيز مسح المنافس (قراءة فقط) وإرساله لصندوق المحادثة');
    } finally {
      setCapturing(false);
    }
  };

  const handlePrintCurrentPage = () => {
    try {
      window.print();
    } catch {
      toast.info('اضغط Ctrl+P لطباعة الصفحة الحالية');
    }
  };

  const handleAddBookmark = async () => {
    const fn = window.electronAPI?.browser?.addBookmark;
    if (!fn) return;
    const res = await fn(profileId, { label: pageTitle || address, url: address });
    if (res.success && Array.isArray(res.bookmarks)) {
      setBookmarks(res.bookmarks);
      toast.success('تم حفظ الصفحة في مفضلات الجلسة');
    } else if (!res.success && res.error) {
      toast.error(res.error);
    }
  };

  const handleRemoveBookmark = async (bookmarkId: string) => {
    const fn = window.electronAPI?.browser?.removeBookmark;
    if (!fn) return;
    const res = await fn(profileId, bookmarkId);
    if (res.success && Array.isArray(res.bookmarks)) {
      setBookmarks(res.bookmarks);
      toast.info('تمت إزالة الرابط من مفضلات الجلسة');
    }
  };

  const handleRevealDownload = async (downloadId: string) => {
    const fn = window.electronAPI?.browser?.revealDownload;
    if (!fn) return;
    const res = await fn(profileId, downloadId);
    if (!res.success || !res.revealed) toast.error('الملف غير موجود في المسار المسجّل');
  };

  const handleSendDownloadToAgent = (item: BrowserDownloadRecord) => {
    const note = item.savedToWorkspace && item.relativePath
      ? `تم تنزيل التقرير «${item.filename}» داخل مجلد العمل المحلي (${item.relativePath}). اقرأه عبر desktop_workspace_read وحلّل أهم النتائج.`
      : `تم تنزيل الملف «${item.filename}» من المتصفح (${item.url || address}) في البروفايل "${profileId}".`;
    onAttachToChat({ note, url: item.url || address, title: item.filename });
    toast.success('تم إرسال الملف للمحادثة');
  };

  const toggleRecording = async () => {
    const api = window.electronAPI?.browser;
    if (!api) return;
    if (recording.recording) {
      const res = await api.recordStop?.();
      if (res?.success) {
        setRecording(res.recording);
        setRecordedBatch(res.batchSteps || []);
        toast.success(`تم إيقاف التسجيل (${res.recording.steps.length} خطوة)`);
      }
      return;
    }
    const res = await api.recordStart?.();
    if (res?.success) {
      setRecording(res.recording);
      setRecordedBatch([]);
      toast.info('بدأ تسجيل خطواتك — تصفّح وانقر كالمعتاد، وكلمات المرور محمية تلقائياً');
    } else if (res && !res.success && res.error) {
      toast.error(res.error);
    }
  };

  const handleClearRecording = async () => {
    const res = await window.electronAPI?.browser?.recordClear?.();
    if (res?.success) setRecording(res.recording);
    else setRecording({ recording: false, profileId, steps: [] });
    setRecordedBatch([]);
  };

  const handleSendRecordingToAgent = (mode: 'run' | 'schedule') => {
    const stepsPayload =
      recordedBatch.length > 0
        ? recordedBatch
        : recording.steps.map((s) => ({
            action: s.redacted ? 'otp_prompt' : s.action,
            ...(s.url ? { url: s.url } : {}),
            ...(s.selector ? { selector: s.selector } : {}),
            ...(s.label && s.action === 'click' ? { text: s.label } : {}),
            ...(s.text && !s.redacted ? { text: s.text } : {}),
            ...(s.value ? { value: s.value } : {}),
            ...(s.key ? { key: s.key } : {}),
          }));
    const header =
      mode === 'schedule'
        ? `احفظ الخطوات المسجلة التالية كروتين يومي مجدول عبر scheduler_create_job على بروفايل المتصفح "${profileId}" باستخدام desktop_browser_act(action="batch"):`
        : `نفّذ الخطوات المسجلة التالية على بروفايل المتصفح "${profileId}" باستخدام desktop_browser_act(action="batch"):`;
    onAttachToChat({
      note: `${header}\n\`\`\`json\n${JSON.stringify({ profile_id: profileId, action: 'batch', steps: stepsPayload }, null, 2)}\n\`\`\``,
      url: address,
      title: pageTitle,
    });
    toast.success(mode === 'schedule' ? 'تم إرسال الروتين للجدولة في المحادثة' : 'تم إرسال الخطوات المسجلة للوكيل');
  };

  const handleSaveMacro = async (name: string): Promise<boolean> => {
    const fn = window.electronAPI?.browser?.saveMacro;
    if (!fn) return false;
    const stepsPayload = (
      recordedBatch.length > 0
        ? recordedBatch
        : recording.steps.map((s) => ({
            action: s.redacted ? 'otp_prompt' : s.action,
            ...(s.url ? { url: s.url } : {}),
            ...(s.selector ? { selector: s.selector } : {}),
            ...(s.label && s.action === 'click' ? { text: s.label } : {}),
            ...(s.text && !s.redacted ? { text: s.text } : {}),
            ...(s.value ? { value: s.value } : {}),
            ...(s.key ? { key: s.key } : {}),
          }))
    ) as unknown as BrowserBatchStep[];
    const res = await fn(profileId, name, stepsPayload);
    if (res.success && Array.isArray(res.macros)) {
      setMacros(res.macros);
      setMacrosOpen(true);
      toast.success(`تم حفظ الروتين «${res.macro.name}» لهذه الجلسة`);
      return true;
    }
    if (!res.success && res.error) toast.error(res.error);
    return false;
  };

  const handleRunMacro = async (macro: SavedBrowserMacro) => {
    const fn = window.electronAPI?.browser?.runMacro;
    if (!fn || runningMacroId) return;
    setRunningMacroId(macro.id);
    try {
      const res = await fn(profileId, macro.id);
      if (!res.success) {
        toast.error(res.error || `تعذر تشغيل الروتين «${macro.name}»`);
        return;
      }
      if (res.failedAtStep) {
        toast.error(`توقف الروتين «${macro.name}» عند الخطوة ${res.failedAtStep}: ${res.error || ''}`);
      } else if (res.loginRequired) {
        toast.warning(`انتهت جلسة الدخول أثناء تشغيل «${macro.name}» — سجّل الدخول ثم أعد التشغيل`);
      } else {
        toast.success(`تم تنفيذ الروتين «${macro.name}» محلياً (${res.completedSteps}/${res.totalSteps} خطوة • 0 توكن)`);
      }
    } finally {
      setRunningMacroId(null);
    }
  };

  const handleSendMacroToAgent = (macro: SavedBrowserMacro) => {
    onAttachToChat({
      note: `نفّذ الروتين المحفوظ «${macro.name}» (${macro.stepCount} خطوة) على بروفايل المتصفح "${profileId}" عبر desktop_browser_act(action="run_macro", profile_id="${profileId}", macro_id="${macro.id}").`,
      url: address,
      title: pageTitle,
    });
    toast.success(`تم إرسال الروتين «${macro.name}» للوكيل`);
  };

  const handleDeleteMacro = async (macroId: string) => {
    const fn = window.electronAPI?.browser?.deleteMacro;
    if (!fn) return;
    const res = await fn(profileId, macroId);
    if (res.success && Array.isArray(res.macros)) {
      setMacros(res.macros);
      toast.info('تم حذف الروتين من الجلسة');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-frame-stage">
      {/* Client-profile isolation bar, CDP @ref Snapshot, Annotate, Proxy, Kill Switch & Pop-out */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/60 bg-frame-sidebar/70 px-2.5 py-1.5 text-[12px]">
        <span className="inline-flex items-center gap-1 rounded-md bg-petrol-tint px-2 py-0.5 font-medium text-petrol">
          <ShieldCheck className="size-3.5" />
          جلسة معزولة:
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
            <Tip label="إضافة جلسة عميل معزولة" side="bottom">
              <button
                type="button"
                onClick={() => setAddingProfile(true)}
                aria-label="إضافة بروفايل عميل"
                className="instant-hover inline-flex size-6 items-center justify-center rounded-md border border-border/70 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
              >
                <Plus className="size-3" />
              </button>
            </Tip>
            <Tip label={activeProxy ? `Proxy نشط: ${activeProxy}` : 'إعداد Proxy قياسي لهذه الجلسة'} side="bottom">
              <button
                type="button"
                onClick={() => {
                  setProxyDraft(activeProxy || '');
                  setProxyOpen((v) => !v);
                }}
                aria-label="إعدادات Proxy الجلسة"
                className={cn(
                  'instant-hover inline-flex size-6 items-center justify-center rounded-md border cursor-pointer',
                  activeProxy
                    ? 'border-petrol/60 bg-petrol-tint text-petrol'
                    : 'border-border/70 text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
              >
                <Network className="size-3" />
              </button>
            </Tip>
            <Tip label="مسح كوكيز وبيانات هذه الجلسة فقط" side="bottom">
              <button
                type="button"
                disabled={!ready}
                onClick={() => void clearCurrentProfile()}
                aria-label="مسح بيانات الجلسة"
                className="instant-hover inline-flex size-6 items-center justify-center rounded-md border border-border/70 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer disabled:opacity-40"
              >
                <Eraser className="size-3" />
              </button>
            </Tip>
          </div>
        )}

        <div className="ms-auto flex items-center gap-1">
          {matchedVaultItem && (
            <Tip label={`ملء بيانات الدخول مشفّرًا لحساب «${matchedVaultItem.label}» بدون كشف كلمة المرور للوكيل`} side="bottom">
              <button
                type="button"
                disabled={!ready || fillingVault}
                onClick={() => void handleVaultAutofill()}
                data-testid="browser-vault-autofill"
                className="instant-hover inline-flex h-7 items-center gap-1 rounded-lg border border-petrol/40 bg-petrol-tint/60 px-2 text-[11px] font-medium text-petrol hover:bg-petrol-tint cursor-pointer disabled:opacity-40"
              >
                {fillingVault ? <Loader2 className="size-3 animate-spin" /> : <KeyRound className="size-3" />}
                <span className="max-w-[110px] truncate">{matchedVaultItem.label}</span>
              </button>
            </Tip>
          )}
          <Tip label={recording.recording ? 'إيقاف تسجيل الخطوات' : 'سجّل خطواتك بالماوس وحوّلها لروتين يعيده الوكيل تلقائياً'} side="bottom">
            <button
              type="button"
              disabled={!ready}
              onClick={() => void toggleRecording()}
              aria-label="تسجيل خطوات للوكيل"
              aria-pressed={recording.recording}
              className={cn(
                'instant-hover inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium cursor-pointer disabled:opacity-40',
                recording.recording
                  ? 'border-destructive bg-destructive text-destructive-foreground'
                  : 'border-border/70 bg-frame-stage text-foreground hover:border-petrol/40 hover:text-petrol',
              )}
            >
              {recording.recording ? (
                <Square className="size-3 fill-current" />
              ) : (
                <Circle className="size-3 fill-destructive text-destructive" />
              )}
              <span>{recording.recording ? `إيقاف (${recording.steps.length})` : 'تعلّم'}</span>
            </button>
          </Tip>
          <Tip label="مسح صفحة منافس (قراءة فقط بدون أي تفاعل) — بديل آمن لصفحات Cloudflare والسوشيال" side="bottom">
            <button
              type="button"
              disabled={capturing || !ready}
              onClick={() => void runCompetitorReadOnlyScan()}
              aria-label="مسح منافس قراءة فقط"
              data-testid="browser-competitor-readonly-scan"
              className="instant-hover inline-flex h-7 items-center gap-1 rounded-lg border border-petrol/40 bg-petrol-tint/50 px-2 text-[11px] font-medium text-petrol hover:bg-petrol-tint cursor-pointer disabled:opacity-40"
            >
              <Eye className="size-3.5" />
              <span>مسح منافس</span>
            </button>
          </Tip>
          <Tip label="التقاط شجرة وصول دلالية (@ref) خفيفة للوكيل عبر CDP" side="bottom">
            <button
              type="button"
              disabled={capturing || !ready}
              onClick={() => void sendSemanticSnapshot()}
              aria-label="لقطة دلالية @ref للوكيل"
              className="instant-hover inline-flex h-7 items-center gap-1 rounded-lg border border-border/70 bg-frame-stage px-2 text-[11px] font-medium text-foreground hover:border-petrol/40 hover:text-petrol cursor-pointer disabled:opacity-40"
            >
              <ScanSearch className="size-3.5 text-petrol" />
              <span dir="ltr" className="font-mono">
                @ref
              </span>
            </button>
          </Tip>
          <Tip label="انقر على أي جزء بالصفحة لإرسال ملاحظة ولقطة للوكيل" side="bottom">
            <button
              type="button"
              disabled={!ready}
              onClick={() => void toggleAnnotateMode()}
              aria-pressed={annotateMode}
              className={cn(
                'instant-hover inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11.5px] font-medium cursor-pointer disabled:opacity-40',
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
              disabled={capturing || !ready}
              onClick={() => void sendFullSnapshot()}
              aria-label="لقطة للشات"
              className="instant-hover inline-flex size-7 items-center justify-center rounded-lg border border-border/70 bg-frame-stage text-muted-foreground hover:text-petrol cursor-pointer disabled:opacity-40"
            >
              {capturing ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
            </button>
          </Tip>
          <Tip label={killSwitchActive ? 'إعادة تفعيل أوامر المتصفح' : 'إيقاف فوري لأوامر الإيجنت (Kill Switch)'} side="bottom">
            <button
              type="button"
              disabled={!ready}
              onClick={() => void toggleKillSwitch()}
              aria-label="إيقاف فوري لأوامر المتصفح"
              aria-pressed={killSwitchActive}
              className={cn(
                'instant-hover inline-flex size-7 items-center justify-center rounded-lg border cursor-pointer disabled:opacity-40',
                killSwitchActive
                  ? 'border-destructive bg-destructive text-destructive-foreground'
                  : 'border-border/70 bg-frame-stage text-destructive hover:bg-destructive/10',
              )}
            >
              <OctagonAlert className="size-3.5" />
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
                : `الوكيل يقود الصفحة الآن عبر CDP (${agentActivity?.action ?? 'تصفح'})`}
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

      {/* Optional Per-Profile Proxy Bar */}
      {proxyOpen && (
        <form
          onSubmit={(e) => void saveProfileProxy(e)}
          className="flex shrink-0 items-center gap-1.5 border-b border-border/60 bg-frame-sidebar px-2.5 py-1.5 text-[11.5px]"
        >
          <span className="shrink-0 font-medium text-muted-foreground">Proxy الجلسة:</span>
          <input
            type="text"
            dir="ltr"
            value={proxyDraft}
            onChange={(e) => setProxyDraft(e.target.value)}
            placeholder="http://host:port  or  socks5://host:1080"
            aria-label="عنوان Proxy الجلسة"
            className="min-w-0 flex-1 rounded-md border border-border/70 bg-frame-stage px-2 py-1 font-mono text-[11px] text-foreground outline-none focus:border-petrol"
          />
          <button
            type="submit"
            className="rounded-md bg-petrol px-2.5 py-1 text-[11px] font-medium text-on-petrol cursor-pointer"
          >
            حفظ
          </button>
          <button
            type="button"
            onClick={() => setProxyOpen(false)}
            aria-label="إغلاق إعدادات Proxy"
            className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </form>
      )}

      {/* Multi-Tab Strip inside the Active Isolated Profile */}
      {ready && tabs.length > 0 && (
        <div
          role="tablist"
          aria-label="تبويبات الجلسة الحالية"
          className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border/60 bg-frame-sidebar/50 px-2 py-1 text-[11px]"
        >
          {tabs.map((t) => (
            <div
              key={t.id}
              role="tab"
              aria-selected={t.active}
              onClick={() => void switchTab(t.id)}
              className={cn(
                'group flex max-w-[160px] shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 cursor-pointer transition-colors',
                t.active
                  ? 'border-border/80 bg-frame-stage font-medium text-foreground shadow-2xs'
                  : 'border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground',
              )}
            >
              {t.loading ? (
                <Loader2 className="size-3 shrink-0 animate-spin text-petrol" />
              ) : (() => {
                let hostInitial = '';
                try {
                  hostInitial = new URL(t.url || '').hostname.replace(/^www\./, '').charAt(0).toUpperCase();
                } catch {
                  hostInitial = '';
                }
                return hostInitial ? (
                  <span
                    aria-hidden="true"
                    className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-xs bg-petrol-tint font-mono text-[9px] font-bold text-petrol"
                  >
                    {hostInitial}
                  </span>
                ) : (
                  <Globe className="size-3 shrink-0 opacity-60" />
                );
              })()}
              <span className="truncate">{t.title || 'تبويب'}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void removeTab(t.id);
                }}
                aria-label={`إغلاق تبويب ${t.title || ''}`}
                className="rounded p-0.5 text-muted-foreground opacity-65 hover:bg-surface-hover hover:text-foreground group-hover:opacity-100 cursor-pointer"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}
          <Tip label="فتح تبويب جديد داخل نفس الجلسة المعزولة" side="bottom">
            <button
              type="button"
              onClick={() => void openNewTab()}
              aria-label="تبويب جديد في الجلسة"
              className="instant-hover inline-flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
            >
              <Plus className="size-3" />
            </button>
          </Tip>
        </div>
      )}

      {/* Navigation & URL bar */}
      <div className="flex shrink-0 items-center gap-1 border-b border-border/60 px-2 py-1.5">
        <button
          type="button"
          disabled={!canBack}
          onClick={() => void window.electronAPI?.browser?.embedBack?.()}
          aria-label="رجوع"
          className="instant-hover inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground disabled:opacity-35 cursor-pointer"
        >
          <ArrowRight className="size-3.5" />
        </button>
        <button
          type="button"
          disabled={!canForward}
          onClick={() => void window.electronAPI?.browser?.embedForward?.()}
          aria-label="تقدّم"
          className="instant-hover inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground disabled:opacity-35 cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={() =>
            void (loading ? window.electronAPI?.browser?.embedStop?.() : window.electronAPI?.browser?.embedReload?.())
          }
          aria-label={loading ? 'إيقاف التحميل' : 'إعادة تحميل'}
          className="instant-hover inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          {loading ? <X className="size-3.5" /> : <RotateCw className="size-3.5" />}
        </button>
        <form
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border/70 bg-frame-sidebar/70 px-2 py-1 focus-within:border-petrol/50"
          onSubmit={(e) => {
            e.preventDefault();
            editingAddressRef.current = false;
            navigate(address);
          }}
        >
          <Globe className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            type="text"
            dir="ltr"
            value={address}
            onFocus={() => {
              editingAddressRef.current = true;
            }}
            onBlur={() => {
              editingAddressRef.current = false;
            }}
            onChange={(e) => setAddress(e.target.value)}
            aria-label="عنوان الصفحة"
            className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-foreground outline-none"
          />
        </form>
        <Tip label="طباعة الصفحة (Ctrl+P)" side="bottom">
          <button
            type="button"
            onClick={handlePrintCurrentPage}
            aria-label="طباعة الصفحة"
            className="instant-hover inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <Printer className="size-3.5" />
          </button>
        </Tip>
      </div>

      {/* Per-profile bookmarks + Session Login Alert + Live Teach/Record Macro Bar + Saved Macros & Downloads Trays */}
      <BrowserProfileExtrasBar
        profileId={profileId}
        currentUrl={address}
        currentTitle={pageTitle}
        ready={ready}
        bookmarks={bookmarks}
        downloads={downloads}
        downloadsOpen={downloadsOpen}
        onToggleDownloads={() => setDownloadsOpen((v) => !v)}
        macros={macros}
        macrosOpen={macrosOpen}
        onToggleMacros={() => setMacrosOpen((v) => !v)}
        runningMacroId={runningMacroId}
        recording={recording}
        loginRequired={loginRequired}
        loginReason={loginReason}
        matchedVaultLabel={matchedVaultItem?.label ?? null}
        fillingVault={fillingVault}
        userTookOver={userTookOver}
        killSwitchActive={killSwitchActive}
        agentBusy={agentBusy}
        onNavigate={navigate}
        onAddBookmark={() => void handleAddBookmark()}
        onRemoveBookmark={(id) => void handleRemoveBookmark(id)}
        onRevealDownload={(id) => void handleRevealDownload(id)}
        onSendDownloadToAgent={handleSendDownloadToAgent}
        onStopRecording={() => void toggleRecording()}
        onClearRecording={() => void handleClearRecording()}
        onSendRecordingToAgent={handleSendRecordingToAgent}
        onSaveMacro={handleSaveMacro}
        onRunMacro={(m) => void handleRunMacro(m)}
        onSendMacroToAgent={handleSendMacroToAgent}
        onDeleteMacro={(id) => void handleDeleteMacro(id)}
        onVaultAutofill={() => void handleVaultAutofill()}
        onToggleTakeover={() => void toggleTakeover()}
      />

      {/* Native WebContentsView Viewport Anchor + Frozen Annotate & Pin Overlay */}
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden bg-frame-sidebar/40">
        {embedError ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
            <Globe className="size-8 opacity-40" />
            <p>{embedError}</p>
          </div>
        ) : !ready ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-petrol" />
            <span>جارٍ تجهيز جلسة المتصفح المعزولة…</span>
          </div>
        ) : (
          <>
            {annotateMode && (
              <div
                role="region"
                aria-label="طبقة التأشير على الصفحة"
                onClick={handleOverlayClick}
                className="absolute inset-0 z-20 cursor-crosshair bg-frame-stage"
              >
                {frozenFrameUrl && (
                  <img
                    src={frozenFrameUrl}
                    alt=""
                    draggable={false}
                    className="pointer-events-none h-full w-full select-none object-cover object-top"
                  />
                )}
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
