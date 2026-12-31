import React, { useEffect, useRef, useState } from 'react';
import { AppWindow, Building2, Clipboard, ExternalLink, Loader2, Pin, PinOff, Plus, X } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import type { AgentRecord, CompanyOption } from '@shared/contract';
import { UnifiedApprovalCard, useAgentChat } from '@/components/chat';
import { FileDrop } from '@/components/chat/FileDrop';
import { PromptQueuePanel } from '@/components/chat/PromptQueuePanel';
import { UnifiedChatComposer } from '@/components/chat/UnifiedChatComposer';
import { UnifiedMessageBubble } from '@/components/chat/UnifiedMessageBubble';
import { WindowPickerPopover } from '@/components/chat/WindowPickerPopover';
import type { UnifiedAttachment } from '@/components/chat/types';
import { useAttachments } from '@/components/chat/useAttachments';
import { AgentRow } from '@/components/shell/AgentRow';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { setTeam } from '@/lib/agentFace';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge, desktopTransport } from '@/lib/desktopTransport';
import { replyNotice } from '@/hooks/useRuns';

const LAST_KEY = 'agent-studio:quick-agent';

interface Draft {
  input: string;
  attachments: UnifiedAttachment[];
}

/** The window the global shortcut opens: pick a company & agent, ask, approve inline, and get back to work. */
export const QuickAskPage: React.FC<{ dark: boolean }> = ({ dark }) => {
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [companyId, setCompanyId] = useState<string>('');
  const [switchingCompany, setSwitchingCompany] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [agentId, setAgentId] = useState(() => localStorage.getItem(LAST_KEY));
  const draftRef = useRef<Draft>({ input: '', attachments: [] });
  const agent = agents.find((item) => item.id === agentId) ?? agents[0];

  const loadAgents = () => {
    setProblem(null);
    void bridge()
      .agents.list()
      .then((result) => {
        if (result.success) {
          setTeam(result.agents);
          setAgents(result.agents);
        }
        setProblem(result.success ? (result.agents.length ? null : 'لا يوجد وكلاء بعد') : result.error);
      });
  };

  useEffect(() => {
    loadAgents();
    const api = bridge();
    void Promise.allSettled([api.auth?.getState?.(), api.companies?.list?.()]).then(([authRes, compRes]) => {
      if (authRes.status === 'fulfilled' && authRes.value?.user?.companyId) {
        setCompanyId(authRes.value.user.companyId);
      }
      if (compRes.status === 'fulfilled' && compRes.value?.success) {
        setCompanies(compRes.value.companies);
      }
    });
  }, []);

  const switchCompany = async (nextCompanyId: string) => {
    if (!nextCompanyId || nextCompanyId === companyId || switchingCompany) return;
    setSwitchingCompany(true);
    try {
      const res = await bridge().companies.switchTo(nextCompanyId);
      if (!res.success) {
        toast.error(res.error || 'تعذر تبديل الشركة');
        return;
      }
      setCompanyId(nextCompanyId);
      setAgents([]);
      loadAgents();
    } finally {
      setSwitchingCompany(false);
    }
  };

  const companyPicker =
    companies.length > 1 ? (
      <label className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface-subtle px-1.5 text-[12px] text-foreground">
        <Building2 className="size-3.5 text-muted-foreground" />
        <select
          aria-label="الشركة"
          value={companyId}
          disabled={switchingCompany}
          onChange={(e) => void switchCompany(e.target.value)}
          className="h-7 max-w-[140px] bg-transparent text-[12px] text-foreground focus:outline-none cursor-pointer"
        >
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    ) : null;

  return (
    <div dir="rtl" className="flex h-full flex-col border border-border bg-surface">
      <Toaster position="top-center" theme={dark ? 'dark' : 'light'} />
      {agent ? (
        <Question
          key={`${companyId}:${agent.id}`}
          agent={agent}
          agents={agents}
          companyPicker={companyPicker}
          draft={draftRef}
          onPick={(id) => {
            localStorage.setItem(LAST_KEY, id);
            setAgentId(id);
          }}
        />
      ) : (
        <>
          <Bar title="سؤال سريع" onClose={() => void bridge().quick.dismiss(false)}>
            {companyPicker}
          </Bar>
          <p role="status" className="p-5 text-[15px] text-muted-foreground">
            {problem ?? 'جارٍ تحميل وكلاء شركتك…'}
          </p>
        </>
      )}
    </div>
  );
};

const Bar: React.FC<{ title: string; onClose: () => void; children?: React.ReactNode }> = ({ title, onClose, children }) => (
  <header className="app-drag flex h-11 shrink-0 items-center gap-1 border-b border-border/70 pe-1.5 ps-4 select-none">
    <h1 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">{title}</h1>
    <div className="app-no-drag flex items-center gap-1">
      {children}
      <button
        type="button"
        onClick={onClose}
        aria-label="إغلاق"
        title="إغلاق (Esc)"
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  </header>
);

const Question: React.FC<{
  agent: AgentRecord;
  agents: AgentRecord[];
  companyPicker?: React.ReactNode;
  /** What was written so far, kept when another agent is picked for it. */
  draft: React.MutableRefObject<Draft>;
  onPick: (agentId: string) => void;
}> = ({ agent, agents, companyPicker, draft, onPick }) => {
  const { name } = agentTitle(agent);
  /** The running turn was stopped, or asked for a decision: neither is a reply to announce. */
  const quietRef = useRef(false);
  const chat = useAgentChat({
    agentId: agent.id,
    agentName: name,
    transport: desktopTransport,
    storagePrefix: 'agent-studio-quick',
    onApprovalRaised: () => {
      quietRef.current = true;
    },
  });
  const { activeId, attachments, input, messages, newSession, sending, setAttachments, setInput, stopping } = chat;
  const { addFiles } = useAttachments(attachments, setAttachments);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [clipText, setClipText] = useState<string | null>(null);
  const [windowPickerOpen, setWindowPickerOpen] = useState(false);
  const [pinned, setPinned] = useState(false);

  const togglePinned = async () => {
    const next = !pinned;
    setPinned(next);
    await bridge().quick.setPinned?.(next);
    toast.info(next ? 'تم تثبيت النافذة العائمة فوق كل البرامج' : 'تم إلغاء التثبيت العائم');
  };

  useEffect(() => {
    const api = bridge();
    if (!api.os?.peekClipboard) return;
    void api.os.peekClipboard().then((res) => {
      if (res.success && res.text && res.text.length >= 4) setClipText(res.text);
    });
  }, []);

  // Always a new conversation, carrying over what was written for the agent picked before this one.
  useEffect(() => {
    const { input: text, attachments: files } = draft.current;
    newSession();
    setInput(text);
    setAttachments(files);
    inputRef.current?.focus();
  }, [draft, newSession, setAttachments, setInput]);
  useEffect(() => {
    draft.current = { input, attachments };
  }, [attachments, draft, input]);
  useEffect(() => endRef.current?.scrollIntoView({ block: 'end' }), [messages]);

  const continueWith = { open: 'chat', agentId: agent.id, sessionId: activeId };
  const latest = useRef({ sending, pinned, continueWith, messages });
  latest.current = { sending, pinned, continueWith, messages };

  useEffect(() => {
    const dismiss = () => void bridge().quick.dismiss(latest.current.sending);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !latest.current.pinned) dismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    const off = bridge().quick.onDismiss(dismiss);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      off();
    };
  }, []);

  // Put away while the agent worked: say that it answered, and let the window go.
  const workedRef = useRef(false);
  useEffect(() => {
    if (stopping) quietRef.current = true;
  }, [stopping]);
  useEffect(() => {
    if (sending) {
      workedRef.current = true;
      quietRef.current = false;
      return;
    }
    if (!workedRef.current) return;
    workedRef.current = false;
    if (document.visibilityState === 'visible') return;
    const turn = latest.current.messages;
    if (!quietRef.current) {
      const asked = [...turn].reverse().find((message) => message.role === 'user')?.text ?? '';
      const failed = turn[turn.length - 1]?.role === 'error';
      void bridge().os.notify({ ...replyNotice(name, asked, failed), clickPayload: latest.current.continueWith });
    }
    void bridge().quick.dismiss(false);
  }, [name, sending]);

  const lastReply = [...messages].reverse().find((message) => message.role === 'agent')?.id;

  const inlineApprovals = chat.pending.filter((item) => item.threadId && item.threadId === activeId);

  return (
    <>
      <Bar title={messages.length ? name : 'النافذة العائمة'} onClose={() => void bridge().quick.dismiss(sending)}>
        {companyPicker}
        <Tip label={pinned ? 'إلغاء التثبيت فوق النوافذ' : 'تثبيت فوق كل البرامج (Always on Top)'} side="bottom">
          <Button
            variant="ghost"
            size="sm"
            aria-label={pinned ? 'إلغاء التثبيت' : 'تثبيت فوق النوافذ'}
            aria-pressed={pinned}
            className={cn(pinned && 'bg-petrol-tint text-petrol')}
            onClick={() => void togglePinned()}
          >
            {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </Button>
        </Tip>
        {Boolean(window.electronAPI?.os?.listWindows) && (
          <Tip label="التقاط نافذة مفتوحة" side="bottom">
            <Button
              variant="ghost"
              size="sm"
              aria-label="التقاط نافذة مفتوحة"
              onClick={() => setWindowPickerOpen((v) => !v)}
            >
              <AppWindow className="size-4" />
            </Button>
          </Tip>
        )}
        {messages.length > 0 && !sending && (
          <>
            <Button variant="ghost" onClick={newSession}>
              <Plus />
              سؤال جديد
            </Button>
            {activeId && (
              <Button variant="ghost" onClick={() => void bridge().quick.continueInMain(continueWith)}>
                <ExternalLink />
                فتح في البرنامج
              </Button>
            )}
          </>
        )}
      </Bar>
      <FileDrop onFiles={(files) => void addFiles(files)} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {messages.length === 0 ? (
            <ul aria-label="الوكلاء" className="grid grid-cols-2 gap-1">
              {agents.map((item) => (
                <li key={item.id}>
                  <AgentRow agent={item} collapsed={false} active={item.id === agent.id} waiting={false} unread={false} onSelect={() => onPick(item.id)} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-4">
              {messages.map((message) => (
                <UnifiedMessageBubble key={message.id} message={message} isLastAgentMessage={message.id === lastReply} />
              ))}
              {sending && (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin text-petrol" />
                  {stopping ? 'جاري الإيقاف…' : 'جاري تجهيز الرد…'}
                </p>
              )}
              {!sending && inlineApprovals.length > 0 && (
                <div className="space-y-2 rounded-xl border border-border/70 bg-card">
                  {inlineApprovals.map((approval) => (
                    <UnifiedApprovalCard
                      key={approval.id}
                      approval={approval}
                      busy={chat.decidingId === approval.id}
                      onDecide={(item, ok, reason) => void chat.decideApproval(item, ok, reason)}
                    />
                  ))}
                  <div className="px-4 pb-3">
                    <Button size="sm" variant="ghost" onClick={() => void bridge().quick.continueInMain({ open: 'approvals' })}>
                      مراجعة الموافقة في البرنامج
                    </Button>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>
        <div className="shrink-0 space-y-2 p-3 pt-0">
          <WindowPickerPopover
            open={windowPickerOpen}
            onClose={() => setWindowPickerOpen(false)}
            onCaptured={({ name: winName, dataUrl }) => {
              setAttachments((prev) => [
                ...prev,
                {
                  id: `qwin-${Date.now()}`,
                  type: 'image',
                  mimeType: 'image/jpeg',
                  name: winName,
                  dataUrl,
                },
              ]);
              toast.success(`تم إرفاق «${winName}»`);
            }}
          />
          {clipText && !input.trim() && messages.length === 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-surface-subtle px-2.5 py-1.5 text-[12px]">
              <Clipboard className="size-3.5 shrink-0 text-petrol" />
              <span className="min-w-0 flex-1 truncate text-muted-foreground">في الحافظة: {clipText}</span>
              <button
                type="button"
                onClick={() => {
                  setInput(clipText);
                  setClipText(null);
                  inputRef.current?.focus();
                }}
                className="shrink-0 font-medium text-petrol hover:underline cursor-pointer"
              >
                استخدام
              </button>
              <button type="button" onClick={() => setClipText(null)} aria-label="إخفاء الحافظة" className="text-muted-foreground hover:text-foreground cursor-pointer">
                <X className="size-3.5" />
              </button>
            </div>
          )}
          <PromptQueuePanel
            items={chat.queuedPrompts}
            onSteer={(item) => chat.steerNow(item.text, item.id)}
            onRemove={chat.removeQueuedPrompt}
            onClear={chat.clearQueue}
          />
          <UnifiedChatComposer
            agentName={name}
            mode={chat.mode}
            onModeChange={chat.setMode}
            input={input}
            setInput={setInput}
            attachments={attachments}
            setAttachments={setAttachments}
            sending={sending}
            stopping={stopping}
            onSend={() => void chat.sendMessage()}
            onStop={() => void chat.stopGeneration()}
            onEnqueue={chat.enqueuePrompt}
            onSteer={(text) => chat.steerNow(text)}
            inputRef={inputRef}
          />
        </div>
      </FileDrop>
    </>
  );
};
