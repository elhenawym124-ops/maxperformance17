import React, { useEffect, useRef, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Mic,
  Monitor,
  Paperclip,
  Send,
  Slash,
  Square,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { bridge } from "@/lib/desktopTransport";
import { classifyAttachmentFile, screenshotAttachment, SUPPORTED_ATTACHMENT_ACCEPT } from "./attachmentKinds";
import { SLASH_COMMANDS } from "./roleStarters";
import type { UnifiedAttachment } from "./types";

interface UnifiedChatComposerProps {
  agentName: string;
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
    <div className="relative space-y-2">
      {/* Slash Command Picker */}
      {slashOpen && (
        <div className="rounded-lg border border-border/70 bg-card p-1 shadow-sm">
          {filteredCommands.map((cmd, index) => (
            <button
              key={cmd.command}
              type="button"
              onClick={() => pickCommand(cmd.template)}
              onMouseEnter={() => setSlashCursor(index)}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-start text-xs cursor-pointer",
                index === slashCursor && "bg-muted",
              )}
            >
              <span className="font-semibold text-primary">{cmd.command}</span>
              <span className="truncate text-muted-foreground">{cmd.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Attachments Strip */}
      {attachments.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
          {attachments.map((att) => (
            <div
              key={att.id}
              className={cn(
                "relative shrink-0 overflow-hidden rounded-lg border border-border/70 bg-muted/40",
                att.type === "image" ? "size-12" : "flex h-9 items-center gap-1.5 ps-2 pe-6",
              )}
            >
              {att.type === "image" ? (
                <img src={att.dataUrl} alt={att.name} className="size-full object-cover" />
              ) : (
                <>
                  {att.type === "audio" ? (
                    <Mic className="size-3.5 text-primary" />
                  ) : att.type === "excel" ? (
                    <FileSpreadsheet className="size-3.5 text-primary" />
                  ) : (
                    <FileText className="size-3.5 text-primary" />
                  )}
                  <span className="max-w-[110px] truncate text-[11px] text-foreground">{att.name}</span>
                </>
              )}
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                className="absolute top-1 end-1 rounded-full bg-black/70 p-0.5 text-white hover:bg-destructive cursor-pointer"
                aria-label="إزالة المرفق"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Textarea
        ref={inputRef}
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
        placeholder={`اكتب رسالة أو وجّه ${agentName}… (اكتب / للأوامر السريعة)`}
        aria-label={`اكتب رسالة إلى ${agentName}`}
        className="min-h-[64px] max-h-[200px] resize-none overflow-y-auto text-sm leading-relaxed"
      />

      {excess > 0 && (
        <p role="alert" className="text-[11px] text-destructive">
          النص أطول من المسموح بـ {excess.toLocaleString("en-US")} حرف
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={SUPPORTED_ATTACHMENT_ACCEPT}
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            title="إرفاق صورة أو صوت أو PDF أو Excel أو Word"
            aria-label="إرفاق ملف"
          >
            <Paperclip className="size-3.5" />
            <span className="hidden sm:inline">إرفاق</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCaptureScreen()}
            disabled={capturing || attachments.length >= MAX_ATTACHMENTS}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-40"
            title="التقاط الشاشة الحالية وإرفاقها للوكيل"
            aria-label="التقاط الشاشة"
          >
            <Monitor className="size-3.5" />
            <span className="hidden sm:inline">{capturing ? "جارٍ الالتقاط…" : "لقطة شاشة"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSlash((v) => !v)}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            title="أوامر سريعة"
            aria-label="أوامر سريعة"
          >
            <Slash className="size-3.5" />
            <span className="hidden sm:inline">أوامر</span>
          </button>

        </div>

        {sending ? (
          <Button
            size="sm"
            variant="destructive"
            className="h-8 gap-1.5 px-3 text-xs active:scale-[0.97]"
            onClick={onStop}
            disabled={stopping}
          >
            <Square className="size-3 fill-current" />
            {stopping ? "جاري الإيقاف…" : "إيقاف"}
          </Button>
        ) : (
          <Button
            size="sm"
            className="h-8 gap-1.5 px-3 text-xs active:scale-[0.97]"
            onClick={onSend}
            disabled={!canSend}
          >
            <Send className="size-3.5" />
            إرسال
          </Button>
        )}
      </div>
    </div>
  );
};

export default UnifiedChatComposer;
