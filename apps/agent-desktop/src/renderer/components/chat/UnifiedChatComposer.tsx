import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, Loader2, Monitor, Paperclip, Plus, Slash, Square, X } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/cn";
import { bridge } from "@/lib/desktopTransport";
import { classifyAttachmentFile, screenshotAttachment, SUPPORTED_ATTACHMENT_ACCEPT } from "./attachmentKinds";
import { AttachmentIcon } from "./AttachmentIcon";
import { SLASH_COMMANDS } from "./roleStarters";
import type { UnifiedAttachment, UnifiedChatMode } from "./types";

interface UnifiedChatComposerProps {
  agentName: string;
  mode: UnifiedChatMode;
  onModeChange: (mode: UnifiedChatMode) => void;
  input: string;
  setInput: (val: string) => void;
  attachments: UnifiedAttachment[];
  setAttachments: React.Dispatch<React.SetStateAction<UnifiedAttachment[]>>;
  sending: boolean;
  stopping?: boolean;
  onSend: () => void;
  onStop: () => void;
  inputRef?: React.RefObject<HTMLTextAreaElement>;
}

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;
// The backend JSON body limit is 15 MB; leave room for the message + metadata.
const MAX_TOTAL_DATA_URL_CHARS = 13 * 1024 * 1024;
// Mirrors MAX_SANDBOX_MESSAGE_CHARS in the backend; past it the turn is rejected with 413.
const MAX_MESSAGE_CHARS = 12_000;

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(String(e.target?.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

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
  inputRef,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [showSlash, setShowSlash] = useState(false);
  const [slashCursor, setSlashCursor] = useState(0);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    setShowSlash(input.startsWith("/") && !input.includes(" "));
    setSlashCursor(0);
  }, [input]);

  // Grows with the text up to a comfortable cap, so there is no manual resize grip.
  useEffect(() => {
    const el = inputRef?.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input, inputRef]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    let room = MAX_ATTACHMENTS - attachments.length;
    let totalChars = attachments.reduce((sum, item) => sum + item.dataUrl.length, 0);
    for (const file of Array.from(files)) {
      if (file.size > MAX_BYTES) {
        toast.error(`الملف «${file.name}» أكبر من 8 ميجابايت`);
        continue;
      }
      const classified = classifyAttachmentFile(file);
      if (!classified.ok) {
        if (classified.reason === "legacy_excel") {
          toast.error(`«${file.name}» بصيغة Excel قديمة (.xls) — احفظه بصيغة .xlsx ثم أرفقه`);
        } else if (classified.reason === "legacy_word") {
          toast.error(`«${file.name}» بصيغة Word قديمة (.doc) — احفظه بصيغة .docx ثم أرفقه`);
        } else {
          toast.error("الملفات المدعومة: صور، صوت، PDF، Excel (xlsx/csv)، Word (docx)");
        }
        continue;
      }
      if (room <= 0) {
        toast.error(`الحد الأقصى ${MAX_ATTACHMENTS} مرفقات في الرسالة الواحدة`);
        break;
      }
      const dataUrl = await readDataUrl(file);
      if (!dataUrl) {
        toast.error(`تعذر قراءة الملف «${file.name}»`);
        continue;
      }
      if (totalChars + dataUrl.length > MAX_TOTAL_DATA_URL_CHARS) {
        toast.error("الحجم الإجمالي للمرفقات أكبر من المسموح — قلّل حجم الملفات أو أرسلها في رسائل منفصلة");
        continue;
      }
      room -= 1;
      totalChars += dataUrl.length;
      setAttachments((prev) => [
        ...prev,
        {
          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: classified.type,
          mimeType: classified.mimeType,
          name: file.name,
          dataUrl,
        },
      ]);
    }
    e.target.value = "";
  };

  const handleCaptureScreen = async () => {
    if (capturing) return;
    if (attachments.length >= MAX_ATTACHMENTS) {
      toast.error(`الحد الأقصى ${MAX_ATTACHMENTS} مرفقات في الرسالة الواحدة`);
      return;
    }
    setCapturing(true);
    try {
      const result = await bridge().os.captureScreen();
      if (!result.success) {
        toast.error(result.error || "تعذر التقاط الشاشة");
        return;
      }
      const attachment = screenshotAttachment(result.dataUrl);
      if (!attachment) {
        toast.error("تعذر قراءة لقطة الشاشة");
        return;
      }
      const totalChars = attachments.reduce((sum, item) => sum + item.dataUrl.length, 0);
      if (totalChars + attachment.dataUrl.length > MAX_TOTAL_DATA_URL_CHARS) {
        toast.error("الحجم الإجمالي للمرفقات أكبر من المسموح");
        return;
      }
      setAttachments((prev) => [...prev, attachment]);
    } catch {
      toast.error("تعذر التقاط الشاشة");
    } finally {
      setCapturing(false);
    }
  };

  const filteredCommands = SLASH_COMMANDS.filter(
    (c) => !input.startsWith("/") || c.command.includes(input) || c.label.includes(input.slice(1)),
  );

  const slashOpen = showSlash && filteredCommands.length > 0;
  /** Replaces a typed "/command"; adds to anything else that was already written. */
  const pickCommand = (template: string) => {
    setInput(input.trim() && !input.startsWith("/") ? `${input.trimEnd()}\n${template}` : template);
    setShowSlash(false);
    inputRef?.current?.focus();
  };

  const excess = input.trim().length - MAX_MESSAGE_CHARS;
  const canSend = !sending && excess <= 0 && (input.trim().length > 0 || attachments.length > 0);

  return (
    <div className="relative rounded-2xl border border-border bg-card shadow-sm shadow-foreground/5 transition-colors focus-within:border-petrol/50">
      {slashOpen && (
        <div className="absolute inset-x-0 bottom-full z-10 mb-2 rounded-xl border border-border/70 bg-popover p-1.5 shadow-lg shadow-foreground/10">
          {filteredCommands.map((cmd, index) => (
            <button
              key={cmd.command}
              type="button"
              onClick={() => pickCommand(cmd.template)}
              onMouseEnter={() => setSlashCursor(index)}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm cursor-pointer",
                index === slashCursor && "bg-petrol-tint",
              )}
            >
              <span className="font-medium text-petrol">{cmd.command}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{cmd.label}</span>
            </button>
          ))}
        </div>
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
        ref={inputRef}
        rows={1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (slashOpen && !e.nativeEvent.isComposing) {
            const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            if (step) {
              e.preventDefault();
              setSlashCursor((slashCursor + step + filteredCommands.length) % filteredCommands.length);
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              pickCommand((filteredCommands[slashCursor] ?? filteredCommands[0]).template);
              return;
            }
            if (e.key === "Escape") {
              setShowSlash(false);
              return;
            }
          }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (canSend) onSend();
          }
        }}
        placeholder={`اكتب لـ${agentName}، أو / للأوامر السريعة`}
        aria-label={`اكتب رسالة إلى ${agentName}`}
        className="block max-h-[200px] min-h-12 w-full resize-none overflow-y-auto bg-transparent px-4 pt-3.5 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
      />

      {excess > 0 && (
        <p role="alert" className="px-4 pt-1 text-[13px] text-destructive">
          النص أطول من المسموح بـ {excess.toLocaleString("en-US")} حرف
        </p>
      )}

      <div className="flex items-center gap-1 p-2">
        <input ref={fileRef} type="file" multiple accept={SUPPORTED_ATTACHMENT_ACCEPT} className="hidden" onChange={handleFileChange} />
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
            <DropdownMenuItem disabled={attachments.length >= MAX_ATTACHMENTS} onSelect={() => void handleCaptureScreen()}>
              <Monitor />
              لقطة شاشة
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

        {sending ? (
          <button
            type="button"
            onClick={onStop}
            disabled={stopping}
            aria-label={stopping ? "جاري الإيقاف…" : "إيقاف"}
            title="إيقاف"
            className="ms-auto inline-flex size-9 items-center justify-center rounded-full bg-foreground text-background transition-transform cursor-pointer active:scale-[0.95] disabled:opacity-50"
          >
            {stopping ? <Loader2 className="size-4 animate-spin" /> : <Square className="size-3.5 fill-current" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={onSend}
            disabled={!canSend}
            aria-label="إرسال"
            title="إرسال"
            className="ms-auto inline-flex size-9 items-center justify-center rounded-full bg-petrol text-on-petrol transition-[background-color,transform] cursor-pointer hover:bg-petrol-hover active:scale-[0.95] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
          >
            <ArrowUp className="size-5" />
          </button>
        )}
      </div>
    </div>
  );
};

const MODES: Record<UnifiedChatMode, { label: string; hint: string }> = {
  manager: { label: "أنا المدير", hint: "يرد عليك وينفّذ طلباتك" },
  customer_preview: { label: "معاينة كعميل", hint: "يرد كما يرد على عملائك" },
};

export default UnifiedChatComposer;
