import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppWindow, ArrowUp, AtSign, Bot, Check, ChevronDown, ClipboardList, CornerDownLeft, Crop, FolderOpen, Headphones, ListPlus, Loader2, Megaphone, Mic, Monitor, Package, Paperclip, Plus, Reply, ShoppingBag, Slash, Square, Terminal, Truck, User, X } from "lucide-react";
import { toast } from "sonner";
import type { LayoutMode, LocalMcpServerConfig, LocalMcpToolInfo, LocalWorkspaceFile, ScreenDisplayInfo } from "@shared/contract";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tip } from "@/components/ui/tooltip";
import { bridge } from "@/lib/desktopTransport";
import { cn } from "@/lib/cn";
import { SUPPORTED_ATTACHMENT_ACCEPT } from "./attachmentKinds";
import { AttachmentIcon } from "./AttachmentIcon";
import { ComposerMenu } from "./ComposerMenu";
import { mentionAt, useLookup } from "./mentions";
import type { Mention } from "./mentions";
import { findPastPromptCompletion } from "./promptSuggestions";
import { RegionSnipDialog } from "./RegionSnipDialog";
import { SLASH_COMMANDS } from "./roleStarters";
import { useAttachments } from "./useAttachments";
import { useDictation } from "./useDictation";
import type { MessageQuote } from "./UnifiedMessageBubble";
import { VoiceWaveform } from "./VoiceWaveform";
import { WindowPickerPopover } from "./WindowPickerPopover";
import type { UnifiedAttachment, UnifiedChatMode } from "./types";

interface UnifiedChatComposerProps {
  agentName: string;
  mode: UnifiedChatMode;
  onModeChange: (mode: UnifiedChatMode) => void;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  attachments: UnifiedAttachment[];
  setAttachments: React.Dispatch<React.SetStateAction<UnifiedAttachment[]>>;
  sending: boolean;
  stopping?: boolean;
  onSend: () => void;
  onStop: () => void;
  onEnqueue?: (text: string) => void;
  onSteer?: (text: string) => void;
  onVoiceBargeIn?: () => void;
  inputRef?: React.RefObject<HTMLTextAreaElement>;
  replyTo?: MessageQuote | null;
  onClearReply?: () => void;
  ghostSuggestion?: string | null;
  enableSuggestions?: boolean;
  layoutMode?: LayoutMode;
  voiceMode?: boolean;
  onToggleVoiceMode?: () => void;
  planMode?: boolean;
  onTogglePlanMode?: () => void;
}

// Mirrors MAX_SANDBOX_MESSAGE_CHARS in the backend; past it the turn is rejected with 413.
const MAX_MESSAGE_CHARS = 12_000;

const LOOKUP_KINDS = {
  order: { label: "أوردر", Icon: Package },
  product: { label: "منتج", Icon: ShoppingBag },
  customer: { label: "عميل", Icon: User },
  agent: { label: "وكيل", Icon: Bot },
  campaign: { label: "حملة", Icon: Megaphone },
  shipment: { label: "شحنة", Icon: Truck },
};

export const UnifiedChatComposer: React.FC<UnifiedChatComposerProps> = ({
  agentName,
  mode,
  onModeChange,
  input,
  setInput,
  attachments,
  setAttachments,
  sending,
  stopping = false,
  onSend,
  onStop,
  onEnqueue,
  onSteer,
  onVoiceBargeIn,
  inputRef,
  replyTo = null,
  onClearReply,
  ghostSuggestion = null,
  enableSuggestions = true,
  layoutMode = "pro",
  voiceMode = false,
  onToggleVoiceMode,
  planMode = false,
  onTogglePlanMode,
}) => {
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const fieldRef = inputRef ?? ownRef;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [showSlash, setShowSlash] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [mention, setMention] = useState<Mention | null>(null);
  const [localPickerOpen, setLocalPickerOpen] = useState(false);
  const [windowPickerOpen, setWindowPickerOpen] = useState(false);
  const [localFiles, setLocalFiles] = useState<LocalWorkspaceFile[]>([]);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [snipping, setSnipping] = useState(false);
  const [snipSource, setSnipSource] = useState<string | null>(null);
  const [snipDisplays, setSnipDisplays] = useState<ScreenDisplayInfo[]>([]);
  const [snipDisplayId, setSnipDisplayId] = useState<string | null>(null);
  const [mcpPickerOpen, setMcpPickerOpen] = useState(false);
  const [mcpServers, setMcpServers] = useState<LocalMcpServerConfig[]>([]);
  const [selectedMcp, setSelectedMcp] = useState<LocalMcpServerConfig | null>(null);
  const [mcpTools, setMcpTools] = useState<LocalMcpToolInfo[]>([]);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpRunningTool, setMcpRunningTool] = useState<string | null>(null);
  const [mcpArgsText, setMcpArgsText] = useState("{}");
  /** The "@" the user closed the list on. */
  const closedAtRef = useRef<number | null>(null);
  const { addFiles, capture, capturing, full } = useAttachments(attachments, setAttachments);
  const dictation = useDictation((text) => setInput((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text)));

  const openLocalWorkspacePicker = async () => {
    const lw = bridge().localWorkspace;
    if (!lw?.listFiles) return;
    setLocalPickerOpen(true);
    setLoadingLocal(true);
    try {
      const res = await lw.listFiles();
      if (res.success) setLocalFiles(res.files);
      else toast.error(res.error || "تعذر قراءة المجلد المحلي");
    } finally {
      setLoadingLocal(false);
    }
  };

  const attachLocalWorkspaceFile = async (file: LocalWorkspaceFile) => {
    const lw = bridge().localWorkspace;
    if (!lw?.readFile) return;
    const res = await lw.readFile(file.relativePath);
    if (!res.success) {
      toast.error(res.error || "تعذر قراءة الملف المحلي");
      return;
    }
    const block = `\n[ملف من المجلد المحلي: ${file.relativePath}]\n\`\`\`\n${res.content.slice(0, 4000)}\n\`\`\`\n`;
    setInput((prev) => `${prev}${block}`);
    setLocalPickerOpen(false);
    toast.success(`تم إرفاق «${file.name}» من المجلد المحلي`);
  };

  const openLocalMcpPicker = async () => {
    setMcpPickerOpen(true);
    setSelectedMcp(null);
    setMcpTools([]);
    try {
      const cfg = await bridge().settings.get();
      setMcpServers(cfg.localMcpServers ?? []);
    } catch {
      setMcpServers([]);
    }
  };

  const inspectLocalMcpServer = async (srv: LocalMcpServerConfig) => {
    const lm = bridge().localMcp;
    if (!lm?.listTools) return;
    setSelectedMcp(srv);
    setMcpLoading(true);
    setMcpTools([]);
    try {
      const res = await lm.listTools(srv);
      if (res.success) setMcpTools(res.tools);
      else toast.error(res.error || "تعذر قراءة أدوات خادم MCP المحلي");
    } finally {
      setMcpLoading(false);
    }
  };

  const runLocalMcpTool = async (tool: LocalMcpToolInfo) => {
    if (!selectedMcp || !bridge().localMcp?.callTool) return;
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = mcpArgsText.trim() ? (JSON.parse(mcpArgsText) as Record<string, unknown>) : {};
    } catch {
      toast.error("صيغة JSON للمدخلات غير صالحة");
      return;
    }
    setMcpRunningTool(tool.name);
    try {
      const res = await bridge().localMcp.callTool(selectedMcp, tool.name, parsedArgs);
      if (!res.success) {
        toast.error(res.error || "تعذر تنفيذ أداة MCP المحلية");
        return;
      }
      const block = `\n[نتيجة أداة MCP محلية: ${selectedMcp.name} / ${tool.name}]\n\`\`\`json\n${res.output.slice(0, 4000)}\n\`\`\`\n`;
      setInput((prev) => `${prev}${block}`);
      setMcpPickerOpen(false);
      toast.success(`تم إرفاق نتيجة «${tool.name}» في المحادثة`);
    } finally {
      setMcpRunningTool(null);
    }
  };

  const captureRegionSnip = async (displayId?: string) => {
    const osApi = bridge().os;
    if (!osApi?.captureScreen || full) return;
    setSnipping(true);
    try {
      if (!displayId && osApi.listScreens) {
        const screensRes = await osApi.listScreens().catch(() => ({ success: false as const, error: "" }));
        if (screensRes.success) setSnipDisplays(screensRes.displays);
      }
      const res = await osApi.captureScreen(displayId);
      if (!res.success || !res.dataUrl) {
        toast.error((!res.success && res.error) || "تعذر التقاط الشاشة للقص");
        return;
      }
      setSnipDisplayId(res.displayId ?? displayId ?? null);
      setSnipSource(res.dataUrl);
    } finally {
      setSnipping(false);
    }
  };

  useEffect(() => {
    setShowSlash(input.startsWith("/") && !input.includes(" "));
    setCursor(0);
  }, [input]);

  // Grows with the text up to a comfortable cap, so there is no manual resize grip.
  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [fieldRef, input]);

  const filteredCommands = SLASH_COMMANDS.filter(
    (c) => !input.startsWith("/") || c.command.includes(input) || c.label.includes(input.slice(1)),
  );

  const slashOpen = showSlash && filteredCommands.length > 0;
  /** Replaces a typed "/command"; adds to anything else that was already written. */
  const pickCommand = (index: number) => {
    const { template } = filteredCommands[index] ?? filteredCommands[0];
    setInput(input.trim() && !input.startsWith("/") ? `${input.trimEnd()}\n${template}` : template);
    setShowSlash(false);
    fieldRef.current?.focus();
  };

  const found = useLookup(mention?.query ?? null);
  const matches = found ?? [];
  const searching = Boolean(mention && mention.query.length >= 2 && !found);
  // Words after an "@" that matched nothing are the rest of the sentence.
  const mentionOpen = Boolean(mention) && !slashOpen && !(found?.length === 0 && mention?.query.includes(" "));
  const trackMention = (el: HTMLTextAreaElement) => {
    const next = el.selectionStart === el.selectionEnd ? mentionAt(el.value, el.selectionStart) : null;
    if (next?.start !== closedAtRef.current) closedAtRef.current = null;
    setMention(closedAtRef.current === null ? next : null);
  };
  /** Puts text at the caret, in place of the "@…" when one is being typed. */
  const insertText = (text: string, from?: number) => {
    const el = fieldRef.current;
    const end = el?.selectionStart ?? input.length;
    const start = from ?? end;
    setInput(input.slice(0, start) + text + input.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
      if (el) trackMention(el);
    });
  };
  const pickMatch = (index: number) => {
    if (mention && matches[index]) insertText(`${matches[index].text} `, mention.start);
    setMention(null);
  };

  const menu = slashOpen
    ? { count: filteredCommands.length, pick: pickCommand, close: () => setShowSlash(false) }
    : mentionOpen
      ? {
          count: matches.length,
          pick: pickMatch,
          close: () => {
            closedAtRef.current = mention?.start ?? null;
            setMention(null);
          },
        }
      : null;

  const excess = input.trim().length - MAX_MESSAGE_CHARS;
  const canSend = !sending && dictation.state === "idle" && excess <= 0 && (input.trim().length > 0 || attachments.length > 0);
  const pastCompletion = useMemo(
    () => (enableSuggestions && !menu && input.trim().length >= 3 ? findPastPromptCompletion(input) : null),
    [enableSuggestions, input, menu],
  );
  const activeGhost = enableSuggestions && !sending && !menu ? (input.trim() ? pastCompletion : ghostSuggestion) : null;

  return (
    <div className="composer-shell relative rounded-2xl border border-border/80 bg-frame-elevated shadow-sm shadow-foreground/5">
      <div className="composer-focus-edge rounded-b-2xl" aria-hidden="true" />
      {replyTo && (
        <div className="flex items-center gap-2 border-b border-border/60 bg-surface-subtle/70 px-3.5 py-2 text-[12px] rounded-t-2xl">
          <Reply className="size-3.5 shrink-0 text-petrol" />
          <div className="min-w-0 flex-1 truncate text-muted-foreground">
            <span className="font-medium text-foreground">ردًا على {replyTo.author}: </span>
            {replyTo.excerpt}
          </div>
          {onClearReply && (
            <button
              type="button"
              onClick={onClearReply}
              aria-label="إلغاء الرد بالاقتباس"
              className="rounded p-0.5 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}
      {slashOpen && (
        <ComposerMenu
          label="أوامر سريعة"
          items={filteredCommands.map((cmd) => ({ key: cmd.command, title: cmd.command, detail: cmd.label }))}
          cursor={cursor}
          onCursor={setCursor}
          onPick={pickCommand}
        />
      )}
      {mentionOpen && mention && (
        <ComposerMenu
          label="أوردر أو منتج أو عميل"
          items={matches.map((item) => {
            const { label, Icon } = LOOKUP_KINDS[item.kind];
            return {
              key: `${item.kind}:${item.id}`,
              icon: <Icon role="img" aria-label={label} className="size-4 shrink-0 text-muted-foreground" />,
              title: item.title,
              detail: item.detail,
            };
          })}
          note={searching ? "جارٍ البحث…" : found ? `لا نتائج لـ«${mention.query}»` : "رقم أوردر، أو اسم منتج أو عميل"}
          cursor={cursor}
          onCursor={setCursor}
          onPick={pickMatch}
        />
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3 pt-3">
          {attachments.map((att) => (
            <div
              key={att.id}
              className={cn(
                "relative overflow-hidden rounded-lg border border-border/70",
                att.type === "image" ? "size-14" : "flex h-10 items-center gap-2 pe-8 ps-2.5",
              )}
            >
              {att.type === "image" ? (
                <img src={att.dataUrl} alt={att.name} className="size-full object-cover" />
              ) : (
                <>
                  <AttachmentIcon type={att.type} />
                  <span className="max-w-[160px] truncate text-[13px] text-foreground">{att.name}</span>
                </>
              )}
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                className="absolute end-1 top-1 rounded-full bg-foreground/80 p-0.5 text-background cursor-pointer hover:bg-destructive"
                aria-label="إزالة المرفق"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <textarea
        ref={fieldRef}
        rows={1}
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          trackMention(e.target);
        }}
        onSelect={(e) => trackMention(e.currentTarget)}
        onPaste={(e) => {
          // Cells copied from Excel come as text and a picture of it: the text is what was meant.
          const files = Array.from(e.clipboardData.files);
          if (!files.length || e.clipboardData.getData("text/plain")) return;
          e.preventDefault();
          void addFiles(files);
        }}
        onKeyDown={(e) => {
          if (menu && !e.nativeEvent.isComposing) {
            const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            if (step && menu.count) {
              e.preventDefault();
              setCursor((cursor + step + menu.count) % menu.count);
              return;
            }
            if (e.key === "Enter" && !e.shiftKey && (menu.count || searching)) {
              e.preventDefault();
              if (menu.count) menu.pick(cursor);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              menu.close();
              return;
            }
          }
          if (activeGhost && !e.nativeEvent.isComposing) {
            const atEnd = (e.currentTarget.selectionStart ?? input.length) === input.length;
            if (e.key === "Tab" || (e.key === "ArrowRight" && atEnd && input.trim().length > 0)) {
              e.preventDefault();
              setInput(activeGhost);
              return;
            }
          }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (canSend) onSend();
            else if (sending && input.trim() && onEnqueue) onEnqueue(input);
          }
        }}
        placeholder={activeGhost && !input ? `${activeGhost}  (اضغط Tab للاستخدام)` : `اكتب لـ${agentName}، / للأوامر، @ لأوردر أو منتج أو عميل`}
        aria-label={`اكتب رسالة إلى ${agentName}`}
        className="chat-scaled-input block max-h-[200px] min-h-11 w-full resize-none overflow-y-auto bg-transparent px-4 pt-3 leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
      />

      {pastCompletion && (
        <div className="flex items-center justify-between gap-2 px-4 pt-1 text-[12px] text-muted-foreground">
          <span className="truncate">إكمال مقترح: {pastCompletion}</span>
          <button
            type="button"
            onClick={() => setInput(pastCompletion)}
            className="shrink-0 rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px] text-petrol hover:bg-petrol-tint cursor-pointer"
          >
            Tab
          </button>
        </div>
      )}

      {excess > 0 && (
        <p role="alert" className="px-4 pt-1 text-[13px] text-destructive">
          النص أطول من المسموح بـ {excess.toLocaleString("en-US")} حرف
        </p>
      )}

      {mcpPickerOpen && (
        <div className="mx-3 mt-1 rounded-xl border border-border/70 bg-surface-subtle p-2.5 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-foreground">
              {selectedMcp ? `أدوات خادم MCP المحلي: ${selectedMcp.name}` : "اختر خادم MCP محلي (stdio)"}
            </span>
            <button type="button" onClick={() => setMcpPickerOpen(false)} className="text-muted-foreground hover:text-foreground cursor-pointer">
              <X className="size-3.5" />
            </button>
          </div>
          {!selectedMcp ? (
            mcpServers.length === 0 ? (
              <p className="text-muted-foreground">لا توجد خوادم MCP محلية مضافة بعد (أضف خادمًا من الإعدادات ← خوادم MCP المحلية).</p>
            ) : (
              <ul className="space-y-1">
                {mcpServers.map((srv) => (
                  <li key={srv.id}>
                    <button
                      type="button"
                      onClick={() => void inspectLocalMcpServer(srv)}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-start hover:bg-surface-hover cursor-pointer"
                    >
                      <span className="font-medium text-foreground">{srv.name}</span>
                      <span dir="ltr" className="font-mono text-[11px] text-muted-foreground">{srv.command}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : mcpLoading ? (
            <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> جارٍ اكتشاف الأدوات…</p>
          ) : mcpTools.length === 0 ? (
            <p className="text-muted-foreground">لم يُرجع الخادم أي أدوات متاحة.</p>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                dir="ltr"
                value={mcpArgsText}
                onChange={(e) => setMcpArgsText(e.target.value)}
                placeholder='{"query":"..."}'
                aria-label="مدخلات أداة MCP (JSON)"
                className="h-8 w-full rounded-lg border border-border/70 bg-surface px-2.5 font-mono text-[11px] text-foreground"
              />
              <ul className="max-h-32 space-y-1 overflow-y-auto">
                {mcpTools.map((t) => (
                  <li key={t.name} className="flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-surface px-2 py-1">
                    <div className="min-w-0">
                      <p dir="ltr" className="truncate font-mono text-[11px] font-medium text-foreground">{t.name}</p>
                      {t.description && <p className="truncate text-[10.5px] text-muted-foreground">{t.description}</p>}
                    </div>
                    <button
                      type="button"
                      disabled={mcpRunningTool === t.name}
                      onClick={() => void runLocalMcpTool(t)}
                      className="shrink-0 rounded-md bg-petrol px-2 py-1 text-[11px] font-medium text-white hover:bg-petrol-hover disabled:opacity-50 cursor-pointer"
                    >
                      {mcpRunningTool === t.name ? "ينفّذ…" : "تشغيل وإرفاق"}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <RegionSnipDialog
        sourceDataUrl={snipSource}
        displays={snipDisplays}
        activeDisplayId={snipDisplayId}
        switchingDisplay={snipping}
        onSelectDisplay={(id) => void captureRegionSnip(id)}
        onClose={() => setSnipSource(null)}
        onConfirm={(croppedDataUrl) => {
          setAttachments((prev) => [
            ...prev,
            {
              id: `snip-${Date.now()}`,
              type: "image",
              mimeType: "image/jpeg",
              name: `snip-${new Date().toLocaleTimeString("en-GB").replace(/:/g, "-")}.jpg`,
              dataUrl: croppedDataUrl,
            },
          ]);
          setSnipSource(null);
          toast.success("تم إرفاق المنطقة المقصوصة بنجاح");
        }}
      />

      <WindowPickerPopover
        open={windowPickerOpen}
        onClose={() => setWindowPickerOpen(false)}
        onCaptured={({ name, dataUrl }) => {
          setAttachments((prev) => [
            ...prev,
            {
              id: `win-${Date.now()}`,
              type: "image",
              mimeType: "image/jpeg",
              name,
              dataUrl,
            },
          ]);
          toast.success(`تم إرفاق لقطة «${name}»`);
        }}
      />

      {localPickerOpen && (
        <div className="mx-3 mt-1 rounded-xl border border-border/70 bg-surface-subtle p-2.5 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-foreground">ملفات المجلد المحلي الآمن</span>
            <button type="button" onClick={() => setLocalPickerOpen(false)} className="text-muted-foreground hover:text-foreground cursor-pointer">
              <X className="size-3.5" />
            </button>
          </div>
          {loadingLocal ? (
            <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> جارٍ القراءة…</p>
          ) : localFiles.length === 0 ? (
            <p className="text-muted-foreground">لا توجد ملفات أو لم يُحدَّد مجلد محلي بعد (اضبطه من الإعدادات).</p>
          ) : (
            <ul className="max-h-36 space-y-1 overflow-y-auto">
              {localFiles.slice(0, 20).map((f) => (
                <li key={f.relativePath}>
                  <button
                    type="button"
                    onClick={() => void attachLocalWorkspaceFile(f)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-start hover:bg-surface-hover cursor-pointer"
                  >
                    <span className="truncate text-foreground">{f.relativePath}</span>
                    <span dir="ltr" className="shrink-0 font-mono text-[10.5px] text-muted-foreground">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {planMode && (
        <div
          data-testid="plan-mode-banner"
          className="mx-3 mt-1 flex items-center justify-between gap-2 rounded-lg border border-petrol/30 bg-petrol-tint/60 px-2.5 py-1.5 text-[12px] text-petrol"
        >
          <span className="flex items-center gap-1.5 font-medium">
            <ClipboardList className="size-3.5 shrink-0" />
            وضع التخطيط مفعّل — سيفحص الوكيل البيانات ويجهّز خطة ومهام بدون تنفيذ أي تعديل
          </span>
          {onTogglePlanMode && (
            <button
              type="button"
              onClick={onTogglePlanMode}
              aria-label="إيقاف وضع التخطيط"
              className="rounded p-0.5 hover:bg-petrol-tint cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-1 p-2">
        <input ref={fileRef} type="file" multiple accept={SUPPORTED_ATTACHMENT_ACCEPT} className="hidden" onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }} />
        <DropdownMenu dir="rtl">
          <DropdownMenuTrigger
            aria-label="إضافة"
            disabled={capturing}
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground disabled:opacity-40"
          >
            <Plus className="size-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start">
            <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
              <Paperclip />
              ملف أو صورة
            </DropdownMenuItem>
            <DropdownMenuItem disabled={full} onSelect={() => void capture()}>
              <Monitor />
              لقطة شاشة
            </DropdownMenuItem>
            <DropdownMenuItem disabled={full || snipping} onSelect={() => void captureRegionSnip()}>
              <Crop />
              قص وطمس منطقة الشاشة
            </DropdownMenuItem>
            {Boolean(window.electronAPI?.os?.listWindows) && (
              <DropdownMenuItem disabled={full} onSelect={() => setWindowPickerOpen(true)}>
                <AppWindow />
                التقاط نافذة مفتوحة
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => void openLocalWorkspacePicker()}>
              <FolderOpen />
              ملف من المجلد المحلي
            </DropdownMenuItem>
            {layoutMode === "pro" && (
              <DropdownMenuItem onSelect={() => void openLocalMcpPicker()}>
                <Terminal />
                أداة MCP محلية
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => insertText(/(^|\s)$/.test(input.slice(0, fieldRef.current?.selectionStart ?? input.length)) ? "@" : " @")}>
              <AtSign />
              أوردر أو منتج أو عميل
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setShowSlash(true)}>
              <Slash />
              أوامر سريعة
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu dir="rtl">
          <DropdownMenuTrigger
            aria-label="وضع المحادثة"
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] transition-colors cursor-pointer hover:bg-surface-hover",
              mode === "manager" ? "text-muted-foreground hover:text-foreground" : "bg-persimmon-tint font-medium text-persimmon-ink",
            )}
          >
            {MODES[mode].label}
            <ChevronDown className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start">
            <DropdownMenuRadioGroup value={mode} onValueChange={(value) => onModeChange(value as UnifiedChatMode)}>
              {(Object.keys(MODES) as UnifiedChatMode[]).map((value) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  <span>
                    <span className="block">{MODES[value].label}</span>
                    <span className="block text-[13px] text-muted-foreground">{MODES[value].hint}</span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {onTogglePlanMode && mode === "manager" && (
          <Tip label={planMode ? "إيقاف وضع التخطيط (قراءة + خطة فقط)" : "وضع التخطيط (/خطة) — فحص وبناء خطة ومهام بدون تنفيذ تعديلات"} side="top">
            <button
              type="button"
              onClick={onTogglePlanMode}
              aria-label="وضع التخطيط"
              aria-pressed={planMode}
              data-testid="plan-mode-toggle"
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] transition-colors cursor-pointer",
                planMode
                  ? "bg-petrol-tint font-medium text-petrol hover:bg-petrol-tint-2"
                  : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
              )}
            >
              <ClipboardList className="size-3.5" />
              <span>تخطيط</span>
            </button>
          </Tip>
        )}

        <div className="ms-auto flex items-center gap-1">
          {onToggleVoiceMode && dictation.state !== "recording" && (
            <Tip label={voiceMode ? "إيقاف المحادثة الصوتية" : "قراءة الردود بالصوت"} side="top">
              <button
                type="button"
                onClick={onToggleVoiceMode}
                aria-label={voiceMode ? "إيقاف وضع المحادثة الصوتية" : "تشغيل وضع المحادثة الصوتية"}
                aria-pressed={voiceMode}
                className={cn(ROUND, voiceMode && "bg-petrol-tint text-petrol hover:bg-petrol-tint-2 hover:text-petrol")}
              >
                <Headphones className="size-4" />
              </button>
            </Tip>
          )}
          {dictation.state === "recording" ? (
            <>
              <span role="status" aria-label="جارٍ التسجيل" className="flex items-center gap-2 px-2 text-sm tabular-nums text-foreground">
                <span className="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none" />
                <VoiceWaveform levels={dictation.levels} />
                {Math.floor(dictation.seconds / 60)}:{String(dictation.seconds % 60).padStart(2, "0")}
              </span>
              <Tip label="إلغاء" side="top">
                <button type="button" onClick={() => dictation.finish(false)} aria-label="إلغاء التسجيل" className={ROUND}>
                  <X className="size-5" />
                </button>
              </Tip>
              <Tip label="إنهاء وإدراج" side="top">
                <button
                  type="button"
                  onClick={() => dictation.finish(true)}
                  aria-label="إنهاء التسجيل"
                  className={cn(ROUND, "bg-petrol-tint text-petrol hover:bg-petrol-tint-2 hover:text-petrol")}
                >
                  <Check className="size-5" />
                </button>
              </Tip>
            </>
          ) : (
            <Tip label="إملاء بالصوت" side="top">
              <button
                type="button"
                onClick={() => {
                  onVoiceBargeIn?.();
                  void dictation.start();
                }}
                disabled={dictation.state === "writing"}
                aria-label={dictation.state === "writing" ? "جارٍ كتابة كلامك" : "إملاء بالصوت"}
                className={ROUND}
              >
                {dictation.state === "writing" ? <Loader2 className="size-4 animate-spin" /> : <Mic className="size-5" />}
              </button>
            </Tip>
          )}
          {sending ? (
            <div className="flex items-center gap-1">
              {input.trim() && onEnqueue && (
                <Tip label="إضافة للطابور (تُنفَّذ بعد انتهاء الرد الحالي)" shortcut="Enter" side="top">
                  <button
                    type="button"
                    onClick={() => onEnqueue(input)}
                    aria-label="إضافة للطابور"
                    className="instant-hover inline-flex h-8 items-center gap-1 rounded-full border border-border/75 bg-frame-sidebar px-2.5 text-[11.5px] font-medium text-foreground hover:border-petrol/40 hover:text-petrol cursor-pointer"
                  >
                    <ListPlus className="size-3.5" />
                    <span>طابور</span>
                  </button>
                </Tip>
              )}
              {input.trim() && onSteer && (
                <Tip label="إيقاف الحالي وتوجيه الوكيل فورًا" side="top">
                  <button
                    type="button"
                    onClick={() => onSteer(input)}
                    aria-label="توجيه فوري"
                    className="instant-hover inline-flex h-8 items-center gap-1 rounded-full bg-petrol px-2.5 text-[11.5px] font-medium text-on-petrol hover:bg-petrol-hover cursor-pointer"
                  >
                    <CornerDownLeft className="size-3.5" />
                    <span>توجيه</span>
                  </button>
                </Tip>
              )}
              <Tip label="إيقاف التوليد" side="top">
                <button
                  type="button"
                  onClick={onStop}
                  disabled={stopping}
                  aria-label={stopping ? "جاري الإيقاف…" : "إيقاف"}
                  className="instant-hover inline-flex size-9 items-center justify-center rounded-full bg-foreground text-background cursor-pointer active:scale-[0.95] disabled:opacity-50"
                >
                  {stopping ? <Loader2 className="size-4 animate-spin" /> : <Square className="size-3.5 fill-current" />}
                </button>
              </Tip>
            </div>
          ) : (
            <Tip label="إرسال" shortcut="Enter" side="top">
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="إرسال"
                className="instant-hover inline-flex size-9 items-center justify-center rounded-full bg-petrol text-on-petrol cursor-pointer hover:bg-petrol-hover active:scale-[0.95] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              >
                <ArrowUp className="size-5" />
              </button>
            </Tip>
          )}
        </div>
      </div>
    </div>
  );
};

const ROUND =
  "instant-hover inline-flex size-9 items-center justify-center rounded-full text-muted-foreground cursor-pointer hover:bg-surface-hover hover:text-foreground disabled:cursor-default disabled:opacity-60";

const MODES: Record<UnifiedChatMode, { label: string; hint: string }> = {
  manager: { label: "أنا المدير", hint: "يرد عليك وينفّذ طلباتك" },
  customer_preview: { label: "معاينة كعميل", hint: "يرد كما يرد على عملائك" },
};

export default UnifiedChatComposer;
