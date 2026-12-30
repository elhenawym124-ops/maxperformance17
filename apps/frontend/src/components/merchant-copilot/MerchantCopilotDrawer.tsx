import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ArrowUpRight, Cpu, AlertCircle, ShieldAlert } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { buildApiUrl } from '../../utils/urlHelper';
import tokenManager from '../../utils/tokenManager';
import { useExecutiveContext } from './useExecutiveContext';
import { useCopilotCloudSessions } from './useCopilotCloudSessions';
import { useCopilotSpecialists } from './useCopilotSpecialists';
import type { SpecialistAgent } from './specialists';
import { CopilotActionCard } from './CopilotActionCard';
import { CopilotSessionsModal } from './CopilotSessionsModal';
import { CopilotInputFooter } from './CopilotInputFooter';
import { CopilotHeader } from './CopilotHeader';
import { AgentStudioMarkdownMessage } from '../agent-studio/AgentStudioMarkdownMessage';
import type { CopilotMessage, ActionCardData } from './types';
import { toast } from 'sonner';

interface MerchantCopilotDrawerProps {
  isOpen: boolean;
  initialSessionId?: string | null;
  onClose: () => void;
}

export const MerchantCopilotDrawer: React.FC<MerchantCopilotDrawerProps> = ({
  isOpen,
  initialSessionId,
  onClose,
}) => {
  const [hasEverOpened, setHasEverOpened] = useState(isOpen);
  useEffect(() => {
    if (isOpen && !hasEverOpened) {
      setHasEverOpened(true);
    }
  }, [isOpen, hasEverOpened]);

  const { context, quickPrompts } = useExecutiveContext();
  const {
    sessions,
    activeSessionId,
    setActiveSessionId,
    loadingSessions,
    sessionsError,
    createNewCloudSession,
    deleteCloudSession,
    loadSessionHistory,
    rewindActiveSession,
    fetchSessions,
  } = useCopilotCloudSessions(context.companyId, initialSessionId, hasEverOpened);

  const {
    specialists,
    selectedAgent,
    setSelectedAgent,
    contextReason,
  } = useCopilotSpecialists({
    companyId: context.companyId,
    pathname: context.pathname,
    enabled: hasEverOpened,
  });

  const [showSessionsList, setShowSessionsList] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sessionError, setSessionError] = useState<{
    code: 'SESSION_NOT_FOUND' | 'FORBIDDEN_SESSION' | 'LOAD_ERROR';
    message: string;
  } | null>(null);

  const handleSelectAgent = useCallback((agent: SpecialistAgent) => {
    setSelectedAgent(agent);
    toast.success(`تم اختيار ${agent.name}`);
  }, [setSelectedAgent]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [telemetry, setTelemetry] = useState<{ model?: string; latency_ms?: number } | null>(null);
  const [attachedImages, setAttachedImages] = useState<string[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const handleStop = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
    toast.info('تم إيقاف تنفيذ الطلب');
  }, []);

  // Handle Escape key to close drawer
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Focus input and scroll down when opened
  useEffect(() => {
    if (isOpen && !showSessionsList && !sessionError) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        inputRef.current?.focus();
      }, 150);
    }
  }, [isOpen, showSessionsList, messages, sessionError]);

  // Load history when active session changes (only after drawer has been opened)
  useEffect(() => {
    if (!hasEverOpened || !activeSessionId) {
      setMessages([]);
      setSessionError(null);
      return;
    }
    let isMounted = true;
    setLoadingHistory(true);
    setSessionError(null);

    (async () => {
      try {
        const result = await loadSessionHistory(activeSessionId);
        if (!isMounted) return;

        if (result.success) {
          setMessages(result.messages);
          setSessionError(null);
        } else {
          // لا نمسح المحادثة الظاهرة عند فشل تحميل الهيستوري — الخطأ يظهر كبانر فوق الرسائل
          setSessionError({
            code: result.errorCode || 'LOAD_ERROR',
            message: result.error || 'الجلسة غير متاحة',
          });
        }
      } catch (err: any) {
        if (!isMounted) return;
        setSessionError({
          code: 'LOAD_ERROR',
          message: 'تعذر الاتصال بالمساعد التنفيذي.',
        });
      } finally {
        if (isMounted) {
          setLoadingHistory(false);
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [activeSessionId, hasEverOpened, loadSessionHistory]);

  // Handle action approvals
  const handleDecision = useCallback(
    async (cardId: string, approved: boolean) => {
      try {
        const res = await apiClient.post<{ success?: boolean; note?: string; approvalStatus?: string }>(
          `/agent-approvals/${cardId}/${approved ? 'approve' : 'reject'}`,
          {
            threadId: activeSessionId,
            reason: approved ? 'اعتمد بواسطة التاجر من المساعد التنفيذي' : 'ألغي الإجراء من قبل التاجر',
          }
        );

        setMessages((prev) =>
          prev.map((msg) => {
            if (!msg.actionCards) return msg;
            return {
              ...msg,
              actionCards: msg.actionCards.map((c) =>
                c.id === cardId ? { ...c, status: approved ? 'approved' : 'rejected' } : c
              ),
            };
          })
        );

        // Surface the execution outcome immediately (the backend mirrors it into
        // the session ledger so it survives reloads and informs the agent).
        const note = res.data?.note;
        if (note) {
          setMessages((prev) => [
            ...prev,
            {
              id: `approval-${Date.now()}`,
              sender: 'assistant',
              text: note,
              timestamp: new Date().toISOString(),
            },
          ]);
        }
      } catch (err: any) {
        const errMsg = err?.response?.data?.message || err?.response?.data?.error || err?.message || 'تعذر تنفيذ قرار الاعتماد';
        toast.error(errMsg);
        console.error('[Copilot] Approval error:', err);
      }
    },
    [activeSessionId]
  );

const compressImageFile = (file: File): Promise<string> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const src = e.target?.result as string;
      if (!src) return resolve('');
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1280;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } else {
          resolve(src);
        }
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
};

  // File upload handler (images, audio, PDF up to 8MB)
  const readRawDataUrl = (file: File): Promise<string> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => resolve((ev.target?.result as string) || '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const MAX_BYTES = 8 * 1024 * 1024;
    for (const file of Array.from(files)) {
      if (file.size > MAX_BYTES) {
        toast.error(`الملف ${file.name} أكبر من 8 ميجابايت`);
        continue;
      }
      try {
        if (file.type.startsWith('image/')) {
          const dataUrl = await compressImageFile(file);
          if (dataUrl) setAttachedImages((prev) => [...prev, dataUrl]);
        } else if (file.type.startsWith('audio/') || file.type === 'application/pdf') {
          const dataUrl = await readRawDataUrl(file);
          if (dataUrl) setAttachedImages((prev) => [...prev, dataUrl]);
        } else {
          toast.error('نوع الملف غير مدعوم (صور، صوت، PDF فقط)');
        }
      } catch (err) {
        console.error('[Copilot] Attachment encode error:', err);
        toast.error('تعذر قراءة الملف المرفق');
      }
    }
    e.target.value = '';
  };

  const handlePasteImage = async (files: File[]) => {
    for (const file of files) {
      try {
        const dataUrl = await compressImageFile(file);
        if (dataUrl) {
          setAttachedImages((prev) => [...prev, dataUrl]);
        }
      } catch (err) {
        console.error('[Copilot] Paste image compress error:', err);
      }
    }
  };

  // Send message
  const handleSendMessage = async (textToSend?: string) => {
    const text = (typeof textToSend === 'string' ? textToSend : inputValue).trim();
    if ((!text && attachedImages.length === 0) || loading) return;

    let targetSessionId = activeSessionId;
    if (!targetSessionId) {
      try {
        targetSessionId = await createNewCloudSession(text.slice(0, 30) || 'فحص صورة مرفقة');
      } catch (sessErr: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            sender: 'assistant',
            text: 'تنبيه: تعذر إنشاء الجلسة السحابية وحفظها في قاعدة البيانات. يرجى التحقق من الاتصال وإعادة المحاولة.',
            timestamp: new Date().toISOString(),
          },
        ]);
        return;
      }
    }

    const currentImages = [...attachedImages];
    setAttachedImages([]);

    const userMsg: CopilotMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text,
      images: currentImages.length > 0 ? currentImages : undefined,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setLoading(true);

    const startTime = Date.now();
    const promptToSend = text || (currentImages.length > 0 ? 'يرجى مراجعة وفحص المرفق والإفادة بالتحليل والإجراء المقترح.' : '');
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Streaming turn: the reply grows live, approvals land as they are raised,
    // and a dropped connection resumes the detached server-side run where it
    // stopped (resume_run_id + last_event_id) instead of losing the answer.
    const assistantMsgId = `asst-${Date.now()}`;
    let streamedText = '';
    let gotFinished = false;
    let runId: string | null = null;
    let lastEventId = 0;

    const patchAssistant = (patch: Partial<CopilotMessage>) =>
      setMessages((prev) => prev.map((m) => (m.id === assistantMsgId ? { ...m, ...patch } : m)));

    const mapActionType = (raw: string): ActionCardData['actionType'] => {
      const norm = (raw || '').toLowerCase().replace(/[.-]/g, '_');
      if (norm.includes('price')) return 'price_update';
      if (norm.includes('cancel')) return 'order_cancel';
      if (norm.includes('confirm')) return 'order_confirm';
      if (norm.includes('discount')) return 'discount_create';
      if (norm.includes('inventory')) return 'inventory_adjust';
      if (norm.includes('shipping')) return 'shipping_update';
      if (norm.includes('learned_rule') || norm.includes('rule')) return 'learned_rule';
      if (norm.includes('agent_skill') || norm.includes('skill')) return 'agent_skill';
      if (norm.includes('agent_spawn') || norm.includes('spawn')) return 'agent_spawn';
      return 'generic';
    };

    const processFrames = (frames: string[]) => {
      for (const frame of frames) {
        const lines = frame.split('\n');
        const dataLine = lines.find((l) => l.startsWith('data: '));
        if (!dataLine) continue;
        const idLine = lines.find((l) => l.startsWith('id: '));
        if (idLine) {
          const seq = parseInt(idLine.slice(4), 10);
          if (Number.isFinite(seq)) lastEventId = seq;
        }
        let evt: Record<string, unknown>;
        try {
          evt = JSON.parse(dataLine.slice(6));
        } catch {
          continue;
        }
        const type = String(evt.type || '');
        if (type === 'run_started' && typeof evt.run_id === 'string' && evt.run_id) {
          runId = evt.run_id;
        } else if (type === 'text_delta' && typeof evt.delta === 'string') {
          streamedText = evt.replace ? evt.delta : streamedText + evt.delta;
          patchAssistant({ text: streamedText });
        } else if (type === 'approval_required' && evt.draft_id) {
          const toolName = String(evt.action_type || '');
          const rawParams = (evt.action_args as Record<string, any>) || {};
          const card: ActionCardData = {
            id: String(evt.draft_id),
            toolCallId: String(evt.draft_id),
            tool: toolName.replace(/[.-]/g, '_') || undefined,
            title: toolName || 'إجراء بانتظار الاعتماد',
            actionType: mapActionType(toolName),
            summary:
              rawParams?.reason ||
              rawParams?.rule_title ||
              rawParams?.name ||
              'إجراء تشغيلي ينتظر اعتمادك النهائي لتطبيقه.',
            parameters: rawParams,
            status: 'pending',
          };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, actionCards: [...(m.actionCards || []), card] } : m,
            ),
          );
        } else if (type === 'run_finished') {
          gotFinished = true;
          const finalReply = String(evt.reply ?? streamedText).trim();
          const toolCalls = Array.isArray(evt.tool_calls) ? (evt.tool_calls as CopilotMessage['toolCalls']) : undefined;
          const attachments = Array.isArray(evt.response_attachments) ? (evt.response_attachments as unknown[]) : [];
          const attachmentUrls = attachments
            .map((a) => (typeof a === 'string' ? a : String((a as Record<string, unknown>)?.url || '')))
            .filter(Boolean);
          patchAssistant({
            text: finalReply || streamedText,
            ...(toolCalls && toolCalls.length ? { toolCalls } : {}),
            streaming: false,
            ...(attachmentUrls.length ? { images: attachmentUrls } : {}),
            telemetry: { latency_ms: Date.now() - startTime },
          });
          setTelemetry({ latency_ms: Date.now() - startTime });
        } else if (type === 'run_error') {
          gotFinished = true;
          patchAssistant({
            text: streamedText || 'تعذر توليد رد من المساعد التنفيذي — أعد المحاولة.',
            streaming: false,
          });
        }
      }
    };

    const readInto = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
      let buffer = '';
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';
        processFrames(frames);
        if (gotFinished) break;
      }
    };

    try {
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          sender: 'assistant',
          text: '',
          timestamp: new Date().toISOString(),
          streaming: true,
        },
      ]);

      const basePayload = {
        message: promptToSend,
        sessionId: targetSessionId,
        agentId: selectedAgent.id || selectedAgent.slug,
        agentSlug: selectedAgent.slug || selectedAgent.id,
        images: currentImages.length > 0 ? currentImages : undefined,
        attachments: currentImages.length > 0 ? currentImages : undefined,
        executiveContext: context,
      };
      const streamUrl = buildApiUrl('ai/chat/stream');
      const authHeaders = tokenManager.createAuthHeaders();

      const firstRes = await fetch(streamUrl, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify(basePayload),
        signal: controller.signal,
      });
      if (firstRes.ok && firstRes.body) {
        await readInto(firstRes.body.getReader());
      }

      let resumeAttempts = 0;
      while (!gotFinished && runId && resumeAttempts < 3) {
        resumeAttempts += 1;
        setReconnecting(true);
        await new Promise((resolve) => setTimeout(resolve, 1000 * resumeAttempts));
        try {
          const resumeRes = await fetch(streamUrl, {
            method: 'POST',
            headers: { ...authHeaders, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
            body: JSON.stringify({ ...basePayload, resumeRunId: runId, lastEventId }),
            signal: controller.signal,
          });
          if (!resumeRes.ok || !resumeRes.body) break;
          await readInto(resumeRes.body.getReader());
        } catch {
          break;
        } finally {
          setReconnecting(false);
        }
      }

      if (!gotFinished) {
        patchAssistant({
          text: streamedText || 'انقطع الاتصال قبل اكتمال الرد — أعد المحاولة.',
          streaming: false,
        });
      }
    } catch (err: any) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError') {
        patchAssistant({ streaming: false });
        return;
      }
      const errorText = err?.response?.data?.error || err?.message || 'تعذر الاتصال بالمساعد التنفيذي.';
      setMessages((prev) =>
        prev.flatMap((m) =>
          m.id === assistantMsgId
            ? streamedText
              ? [{ ...m, streaming: false }]
              : [
                  {
                    id: `err-${Date.now()}`,
                    sender: 'assistant' as const,
                    text: `تنبيه: ${errorText}`,
                    timestamp: new Date().toISOString(),
                  },
                ]
            : [m],
        ),
      );
    } finally {
      abortControllerRef.current = null;
      setLoading(false);
      setReconnecting(false);
    }
  };

  const startNewSession = async () => {
    setShowSessionsList(false);
    setSessionError(null);
    // Lazy session: منعملش صف فاضي على السيرفر — الجلسة بتتخلق أول رسالة فعليًا
    setActiveSessionId('');
    setMessages([]);
  };

  const handleRewind = useCallback(async () => {
    if (loading || messages.length === 0) return;
    setLoading(true);
    try {
      const res = await rewindActiveSession();
      if (res.success && res.messages) {
        setMessages(res.messages);
      } else {
        setMessages((prev) => prev.slice(0, Math.max(0, prev.length - 2)));
      }
    } catch (e) {
      console.warn('[Copilot] Rewind error:', e);
    } finally {
      setLoading(false);
    }
  }, [loading, messages.length, rewindActiveSession]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" dir="rtl">
      {/* Precision Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
      />

      {/* Drawer Surface - Theme Harmonized Chassis */}
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-4 sm:pl-10">
        <aside className="w-screen max-w-md sm:max-w-lg md:max-w-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl animate-in slide-in-from-right duration-250">
          {/* Header */}
          <CopilotHeader
            selectedAgent={selectedAgent}
            onSelectAgent={handleSelectAgent}
            specialists={specialists}
            contextReason={contextReason}
            pageContextLabel={context.pageTitle || context.pathname}
            showSessionsList={showSessionsList}
            onToggleSessionsList={() => setShowSessionsList((prev) => !prev)}
            onNewSession={startNewSession}
            onClose={onClose}
            activeSessionId={sessionError ? null : activeSessionId}
          />

          {showSessionsList ? (
            <CopilotSessionsModal
              sessions={sessions}
              activeSessionId={activeSessionId}
              loading={loadingSessions}
              sessionsError={sessionsError}
              onRetry={fetchSessions}
              onSelectSession={(id) => {
                setSessionError(null);
                setActiveSessionId(id);
                setShowSessionsList(false);
              }}
              onNewSession={startNewSession}
              onDeleteSession={deleteCloudSession}
            />
          ) : sessionError ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-200">
              <div
                className={`p-4 rounded-2xl mb-4 border ${
                  sessionError.code === 'FORBIDDEN_SESSION'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-warning dark:text-amber-400'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                }`}
              >
                {sessionError.code === 'FORBIDDEN_SESSION' ? (
                  <ShieldAlert className="h-8 w-8" />
                ) : (
                  <AlertCircle className="h-8 w-8" />
                )}
              </div>

              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-2">
                {sessionError.code === 'FORBIDDEN_SESSION'
                  ? 'لا تملك صلاحية الوصول إلى هذه الجلسة'
                  : 'الجلسة غير متاحة'}
              </h3>

              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed mb-6">
                {sessionError.code === 'FORBIDDEN_SESSION'
                  ? 'هذا الرابط يخص حساباً أو شركة أخرى ولا يمكن فتحه إلا لصاحب الحساب المسجل.'
                  : 'الجلسة المطلوبة قد تكون حُذفت مسبقاً أو أن رابط الجلسة غير صحيح.'}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSessionError(null);
                    startNewSession();
                  }}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 active:scale-95 transition-all shadow-xs cursor-pointer"
                >
                  بدء جلسة جديدة
                </button>

                {sessions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSessionError(null);
                      setShowSessionsList(true);
                    }}
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-all cursor-pointer"
                  >
                    عرض سجل جلساتي
                  </button>
                )}
              </div>
            </div>
          ) : loadingHistory ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2.5 text-xs py-3">
                <span className="h-2 w-2 rounded-full bg-indigo-600 animate-pulse" />
                <span>جاري استرجاع سجل الجلسة السحابية…</span>
              </div>
            </div>
          ) : (
            <>
              {/* Messages Timeline */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 font-sans text-xs">
                {messages.length === 0 ? (
                  /* Harmonized Onboarding State - Only shown before first message */
                  <div className="py-6 px-1 space-y-6">
                    <div className="space-y-2">
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400 shadow-xs">
                        <Cpu className="h-5 w-5" />
                      </div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white text-wrap: balance">
                        {selectedAgent.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed text-pretty max-w-md">
                        {selectedAgent.description}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        اقتراحات لبدء المحادثة — اختر موضوعاً أو اسأل بحرية:
                      </div>
                      <div className="grid grid-cols-1 gap-2.5">
                        {((quickPrompts && quickPrompts.length > 0)
                          ? quickPrompts.slice(0, 3).map((qp) => qp.prompt)
                          : selectedAgent.suggestedPrompts.slice(0, 3)
                        ).map((prompt, pIdx) => (
                          <button
                            key={pIdx}
                            type="button"
                            onClick={() => handleSendMessage(prompt)}
                            className="group flex items-center justify-between p-3.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 hover:border-indigo-300 dark:hover:border-indigo-700 text-right transition-all active:scale-[0.98] shadow-2xs cursor-pointer"
                          >
                            <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors leading-relaxed">
                              {prompt}
                            </span>
                            <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors flex-shrink-0 mr-2" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      {msg.sender === 'user' ? (
                        /* User Message: Indigo Accent Capsule (Matches Platform Theme) */
                        <div className="flex flex-col items-end max-w-[85%]">
                          {/* Attached images preview in chat message */}
                          {msg.images && msg.images.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-2 justify-end">
                              {msg.images.map((img, i) => (
                                <a
                                  key={i}
                                  href={img}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="relative block rounded-xl overflow-hidden border border-indigo-400/40 max-w-[240px] max-h-52 group shadow-xs cursor-pointer bg-slate-950/20"
                                  title="عرض الصورة بحجمها الكامل"
                                >
                                  <img
                                    src={img}
                                    alt="مرفق"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  />
                                </a>
                              ))}
                            </div>
                          )}
                          {msg.text ? (
                            <div className="rounded-2xl rounded-br-xs bg-indigo-600 text-white px-4 py-2.5 text-xs sm:text-sm shadow-xs leading-relaxed">
                              <p className="whitespace-pre-line text-pretty">{msg.text}</p>
                            </div>
                          ) : null}
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 px-1 tabular-nums font-mono">
                            {new Date(msg.timestamp).toLocaleTimeString('ar-EG', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ) : (
                        /* Assistant Turn: Seamless Surface Integration */
                        <div className="w-full space-y-2 py-1">
                          <div className="flex items-center gap-2 mb-1">
                            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900/40 text-indigo-600 dark:text-indigo-400">
                              <Cpu className="h-3.5 w-3.5" />
                            </div>
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              {selectedAgent.name}
                            </span>
                            <span className="rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 font-mono text-[9px] text-slate-500 dark:text-slate-400">
                              {msg.telemetry?.model || 'DeepSeek-V3'}
                            </span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums font-mono mr-auto">
                              {new Date(msg.timestamp).toLocaleTimeString('ar-EG', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          <div className="pr-8 text-slate-800 dark:text-slate-200 leading-relaxed text-xs sm:text-sm">
                            {msg.streaming && !msg.text ? (
                              <span className="inline-flex gap-1 py-1" aria-label="جاري التوليد">
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-pulse" />
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:150ms]" />
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:300ms]" />
                              </span>
                            ) : (
                              <AgentStudioMarkdownMessage content={msg.text} isUser={false} />
                            )}

                            {/* Render Action Cards */}
                            {msg.actionCards?.map((card) => (
                              <CopilotActionCard key={card.id} card={card} onDecision={handleDecision} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}

                {loading && (
                  <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 text-xs py-3 pr-8">
                    <span className="h-2 w-2 rounded-full bg-indigo-600 animate-pulse" />
                    <span>
                      {reconnecting
                        ? 'اتصالك انقطع — جاري استكمال الرد من حيث توقف…'
                        : 'جاري فحص مؤشرات المنظومة وتوليد القرار التشغيلي…'}
                    </span>
                    {telemetry?.model && (
                      <span className="font-mono text-[9px] text-slate-400 dark:text-slate-500 mr-auto">{telemetry.model}</span>
                    )}
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              <CopilotInputFooter
                inputValue={inputValue}
                setInputValue={setInputValue}
                loading={loading}
                attachedImages={attachedImages}
                onRemoveImage={(idx) => setAttachedImages((prev) => prev.filter((_, i) => i !== idx))}
                onFileUpload={handleFileUpload}
                onPasteImage={handlePasteImage}
                onSendMessage={() => handleSendMessage()}
                onStop={handleStop}
                onRewind={handleRewind}
                canRewind={messages.length > 0 && !loading}
                telemetry={telemetry}
                inputRef={inputRef}
              />
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
