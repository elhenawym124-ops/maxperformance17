import React, { useEffect, useRef, useState } from "react";
import {
  AtSign,
  Bot,
  FileSpreadsheet,
  Gauge,
  GitBranch,
  Loader2,
  Megaphone,
  Package,
  Paperclip,
  PauseCircle,
  Scale,
  Send,
  ShoppingBag,
  Square,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { lookupTeamMentions } from "./teamRoomApi";
import { useTeamRoomI18n } from "./teamRoomI18n";
import type { TeamAgent, TeamAttachment, TeamEffortLevel, TeamLookupItem } from "./types";

interface TeamRoomComposerProps {
  agents: TeamAgent[];
  companyIdOverride?: string | null;
  selectedAgentIds: string[];
  onToggleAgent: (agentId: string) => void;
  onClearAgents: () => void;
  goal: string;
  onGoalChange: (value: string) => void;
  reviewPlanFirst: boolean;
  onReviewPlanFirstChange: (value: boolean) => void;
  peerReview?: boolean;
  onPeerReviewChange?: (value: boolean) => void;
  effort?: TeamEffortLevel;
  onEffortChange?: (value: TeamEffortLevel) => void;
  pauseForApprovals?: boolean;
  onPauseForApprovalsChange?: (value: boolean) => void;
  attachments: TeamAttachment[];
  onAttachmentsChange: React.Dispatch<React.SetStateAction<TeamAttachment[]>>;
  running: boolean;
  isFollowUp: boolean;
  onSubmit: () => void;
  onStop: () => void;
}

const KIND_ICON = {
  order: { label: "أوردر", Icon: Package },
  product: { label: "منتج", Icon: ShoppingBag },
  customer: { label: "عميل", Icon: User },
  agent: { label: "وكيل", Icon: Bot },
  campaign: { label: "حملة", Icon: Megaphone },
};

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_SINGLE_IMAGE_DATA_URL_LEN = 2 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENTS_ENCODED_LEN = 4 * 1024 * 1024;

function getAttachmentEncodedLen(att: TeamAttachment): number {
  return att.type === "image" ? att.data_url.length : att.text.length;
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("read_error"));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("read_error"));
    reader.readAsText(file);
  });
}

function findMentionAtCaret(text: string, caret: number): { start: number; query: string } | null {
  const match = /(?:^|\s)@([^@\n]{0,40})$/.exec(text.slice(0, caret));
  const captured = match?.[1];
  return captured !== undefined ? { start: caret - captured.length - 1, query: captured.trim() } : null;
}

export const TeamRoomComposer: React.FC<TeamRoomComposerProps> = ({
  agents,
  companyIdOverride = null,
  selectedAgentIds,
  onToggleAgent,
  onClearAgents,
  goal,
  onGoalChange,
  reviewPlanFirst,
  onReviewPlanFirstChange,
  peerReview = false,
  onPeerReviewChange,
  effort = "standard",
  onEffortChange,
  pauseForApprovals = false,
  onPauseForApprovalsChange,
  attachments,
  onAttachmentsChange,
  running,
  isFollowUp,
  onSubmit,
  onStop,
}) => {
  const { t } = useTeamRoomI18n();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [mentionItems, setMentionItems] = useState<TeamLookupItem[]>([]);
  const [mentionLoading, setMentionLoading] = useState(false);
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    if (!mention) {
      setMentionItems([]);
      return;
    }
    let cancelled = false;
    setMentionLoading(true);
    const timer = window.setTimeout(async () => {
      const items = await lookupTeamMentions(mention.query || " ", agents, companyIdOverride).catch(() => []);
      if (!cancelled) {
        setMentionItems(items);
        setCursor(0);
        setMentionLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mention, agents, companyIdOverride]);

  const insertMention = (item: TeamLookupItem) => {
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? goal.length;
    if (!mention) return;
    const before = goal.slice(0, mention.start);
    const after = goal.slice(caret);
    const next = `${before}${item.text} ${after}`;
    onGoalChange(next);
    setMention(null);
    setMentionItems([]);
    window.requestAnimationFrame(() => {
      const pos = before.length + item.text.length + 1;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  const handleTextChange = (value: string, caret: number) => {
    onGoalChange(value);
    const detected = findMentionAtCaret(value, caret);
    setMention(detected);
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 4 - attachments.length);
    const picked = Array.from(files).slice(0, remaining);
    const TEXT_EXT = /\.(csv|tsv|txt|md|json)$/i;
    const UNSUPPORTED_IMG_EXT = /\.(svg|bmp|heic|heif|ico|tiff?)$/i;
    let totalEncoded = attachments.reduce((sum, att) => sum + getAttachmentEncodedLen(att), 0);

    for (const file of picked) {
      const mime = String(file.type || "").toLowerCase();
      if (mime.startsWith("image/") || UNSUPPORTED_IMG_EXT.test(file.name)) {
        if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
          toast.error(`صيغة الصورة «${file.name}» غير مدعومة — الصيغ المسموحة فقط: PNG / JPEG / WebP / GIF`);
          continue;
        }
        if (file.size > MAX_SINGLE_IMAGE_DATA_URL_LEN) {
          toast.error(`الصورة «${file.name}» أكبر من الحد المسموح (1.5 ميجابايت للصورة الواحدة)`);
          continue;
        }
        let dataUrl = "";
        try {
          dataUrl = await readFileAsDataURL(file);
        } catch {
          toast.error(`تعذر قراءة الصورة «${file.name}»`);
          continue;
        }
        if (!dataUrl) continue;
        if (dataUrl.length > MAX_SINGLE_IMAGE_DATA_URL_LEN) {
          toast.error(`الصورة «${file.name}» تتجاوز الحد الأقصى المسموح (1.5 ميجابايت للصورة الواحدة)`);
          continue;
        }
        if (totalEncoded + dataUrl.length > MAX_TOTAL_ATTACHMENTS_ENCODED_LEN) {
          toast.error(`إجمالي حجم المرفقات يتجاوز الحد الأقصى المسموح (4 ميجابايت)`);
          continue;
        }
        totalEncoded += dataUrl.length;
        onAttachmentsChange((prev) => {
          const prevTotal = prev.reduce((sum, att) => sum + getAttachmentEncodedLen(att), 0);
          if (prev.length >= 4 || prevTotal + dataUrl.length > MAX_TOTAL_ATTACHMENTS_ENCODED_LEN) return prev;
          return [...prev, { type: "image", name: file.name, mime_type: mime, data_url: dataUrl }];
        });
        continue;
      }

      if (mime.startsWith("text/") || mime === "application/json" || TEXT_EXT.test(file.name)) {
        if (file.size > 512 * 1024) {
          toast.error(`الملف «${file.name}» أكبر من 512 كيلوبايت`);
          continue;
        }
        let text = "";
        try {
          text = (await readFileAsText(file)).trim();
        } catch {
          toast.error(`تعذر قراءة الملف «${file.name}»`);
          continue;
        }
        if (!text) continue;
        const clipped = text.slice(0, 14_000);
        if (totalEncoded + clipped.length > MAX_TOTAL_ATTACHMENTS_ENCODED_LEN) {
          toast.error(`إجمالي حجم المرفقات يتجاوز الحد الأقصى المسموح (4 ميجابايت)`);
          continue;
        }
        totalEncoded += clipped.length;
        onAttachmentsChange((prev) => {
          const prevTotal = prev.reduce((sum, att) => sum + getAttachmentEncodedLen(att), 0);
          if (prev.length >= 4 || prevTotal + clipped.length > MAX_TOTAL_ATTACHMENTS_ENCODED_LEN) return prev;
          return [
            ...prev,
            {
              type: "document",
              name: file.name,
              mime_type: mime || "text/plain",
              text: clipped,
              sizeBytes: file.size,
            },
          ];
        });
        continue;
      }

      toast.error("الملفات المدعومة: صور PNG / JPEG / WebP / GIF أو ملفات CSV / TXT / JSON / MD");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention && mentionItems.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setCursor((prev) => (prev + 1) % mentionItems.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setCursor((prev) => (prev - 1 + mentionItems.length) % mentionItems.length);
        return;
      }
      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
        const picked = mentionItems[cursor];
        if (picked) {
          e.preventDefault();
          insertMention(picked);
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMention(null);
        return;
      }
    }

    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!running && goal.trim()) onSubmit();
    }
  };

  return (
    <div className="relative rounded-xl sm:rounded-2xl border border-border/80 bg-card p-2.5 sm:p-3.5 shadow-sm space-y-2 sm:space-y-3">
      {/* Mention Popover */}
      {mention && (
        <div
          role="listbox"
          aria-label="إشارة سريعة لكيانات الشركة"
          className="absolute inset-x-0 bottom-full z-30 mb-2 max-h-64 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-lg"
        >
          {mentionLoading && mentionItems.length === 0 ? (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              <span>جاري البحث…</span>
            </div>
          ) : mentionItems.length === 0 ? (
            <p className="px-3 py-2 text-xs text-muted-foreground">
              اكتب حرفين على الأقل للبحث في الطلبات، المنتجات، العملاء، الحملات أو الوكلاء
            </p>
          ) : (
            mentionItems.map((item, idx) => {
              const meta = KIND_ICON[item.kind];
              const Icon = meta.Icon;
              return (
                <button
                  key={`${item.kind}:${item.id}`}
                  type="button"
                  role="option"
                  aria-selected={idx === cursor}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertMention(item)}
                  onMouseEnter={() => setCursor(idx)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-xs cursor-pointer",
                    idx === cursor ? "bg-primary/10 text-foreground" : "hover:bg-muted",
                  )}
                >
                  <Icon className="size-3.5 shrink-0 text-primary" />
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground shrink-0">
                    {meta.label}
                  </span>
                  <span className="font-medium truncate">{item.title}</span>
                  {item.detail && (
                    <span className="text-muted-foreground truncate ms-auto">{item.detail}</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Agent Participant Picker */}
      <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 sm:pb-0">
        <span className="text-[11px] font-medium text-muted-foreground shrink-0">الفريق المشارك:</span>
        <button
          type="button"
          disabled={running}
          onClick={onClearAgents}
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer",
            selectedAgentIds.length === 0
              ? "border-primary bg-primary/10 font-semibold text-primary"
              : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          تلقائي ذكي (حسب الهدف)
        </button>
        {agents.map((agent) => {
          const active = selectedAgentIds.includes(agent.id);
          return (
            <button
              key={agent.id}
              type="button"
              disabled={running}
              onClick={() => onToggleAgent(agent.id)}
              className={cn(
                "shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer",
                active
                  ? "border-primary bg-primary/10 font-semibold text-primary"
                  : "border-border/80 text-foreground hover:bg-muted",
              )}
            >
              <span>{agent.name}</span>
            </button>
          );
        })}
      </div>

      {/* Attached Images & Data Files */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map((att, idx) =>
            att.type === "image" ? (
              <div
                key={`${att.name}-${idx}`}
                className="relative group size-14 overflow-hidden rounded-lg border border-border bg-muted"
              >
                <img src={att.data_url} alt={att.name} className="size-full object-cover" />
                <button
                  type="button"
                  onClick={() => onAttachmentsChange((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`إزالة ${att.name}`}
                  className="absolute top-0.5 end-0.5 rounded-full bg-background/90 p-0.5 text-foreground shadow hover:bg-destructive hover:text-destructive-foreground"
                >
                  <X className="size-3" />
                </button>
              </div>
            ) : (
              <div
                key={`${att.name}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5 text-xs text-foreground"
              >
                <FileSpreadsheet className="size-3.5 shrink-0 text-primary" />
                <span className="max-w-[160px] truncate font-medium">{att.name}</span>
                <button
                  type="button"
                  onClick={() => onAttachmentsChange((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`إزالة ${att.name}`}
                  className="rounded p-0.5 text-muted-foreground hover:text-destructive cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              </div>
            ),
          )}
        </div>
      )}

      {/* Textarea */}
      <textarea
        ref={textareaRef}
        rows={isFollowUp ? 2 : 3}
        value={goal}
        disabled={running}
        onChange={(e) => handleTextChange(e.target.value, e.target.selectionStart)}
        onKeyDown={handleKeyDown}
        placeholder={
          isFollowUp
            ? "اكتب توجيه متابعة على نفس الخطة (مثلًا: عدّل الخصم إلى 15% أو استبعد منتجًا محددًا)… استخدم @ للإشارة"
            : "اكتب هدفًا تجاريًا مركّبًا ليتعاون عليه فريق الوكلاء (مخزون + تسعير + تسويق + شحن)… استخدم @ للإشارة لمنتج أو حملة أو طلب"
        }
        className="w-full resize-none rounded-xl border border-border/80 bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
      />

      {/* Footer Toolbar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none min-w-0">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,.csv,.tsv,.txt,.md,.json,text/csv,text/plain,application/json"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={running || attachments.length >= 4}
            onClick={() => fileRef.current?.click()}
            className="h-8 gap-1 text-xs text-muted-foreground shrink-0"
          >
            <Paperclip className="size-3.5" />
            <span>إرفاق ملف / صورة</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={running}
            onClick={() => {
              const el = textareaRef.current;
              const next = goal.endsWith(" ") || !goal ? `${goal}@` : `${goal} @`;
              onGoalChange(next);
              setMention({ start: next.length - 1, query: "" });
              window.requestAnimationFrame(() => {
                el?.focus();
                el?.setSelectionRange(next.length, next.length);
              });
            }}
            className="h-8 gap-1 text-xs text-muted-foreground shrink-0"
          >
            <AtSign className="size-3.5" />
            <span>إشارة @</span>
          </Button>

          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none px-1.5 shrink-0">
            <input
              type="checkbox"
              checked={reviewPlanFirst}
              disabled={running}
              onChange={(e) => onReviewPlanFirstChange(e.target.checked)}
              className="size-3.5 accent-primary cursor-pointer"
            />
            <GitBranch className="size-3 text-primary" />
            <span>{t("reviewPlanFirst")}</span>
          </label>

          {onPeerReviewChange && (
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none px-1.5 shrink-0">
              <input
                type="checkbox"
                checked={peerReview}
                disabled={running}
                onChange={(e) => onPeerReviewChange(e.target.checked)}
                className="size-3.5 accent-primary cursor-pointer"
              />
              <Scale className="size-3 text-primary" />
              <span>{t("peerReview")}</span>
            </label>
          )}

          {onPauseForApprovalsChange && (
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none px-1.5 shrink-0">
              <input
                type="checkbox"
                checked={pauseForApprovals}
                disabled={running}
                onChange={(e) => onPauseForApprovalsChange(e.target.checked)}
                className="size-3.5 accent-primary cursor-pointer"
              />
              <PauseCircle className="size-3 text-primary" />
              <span>{t("pauseBetweenWaves")}</span>
            </label>
          )}

          {onEffortChange && (
            <div
              role="group"
              aria-label={t("effortLabel")}
              className="inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5 shrink-0"
            >
              <Gauge className="size-3 text-muted-foreground ms-1 me-0.5" />
              {(["fast", "standard", "deep"] as const).map((level) => {
                const label =
                  level === "fast"
                    ? t("effortFast")
                    : level === "deep"
                      ? t("effortDeep")
                      : t("effortStandard");
                return (
                  <button
                    key={level}
                    type="button"
                    disabled={running}
                    onClick={() => onEffortChange(level)}
                    aria-pressed={effort === level}
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[11px] transition-colors cursor-pointer",
                      effort === level
                        ? "bg-card font-semibold text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-[11px] text-muted-foreground font-mono whitespace-nowrap shrink-0" dir="ltr">
            Ctrl + Enter
          </span>
          {running ? (
            <Button type="button" variant="destructive" size="sm" onClick={onStop} className="gap-1.5">
              <Square className="size-3.5" />
              <span>إيقاف التشغيل</span>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={!goal.trim()}
              onClick={onSubmit}
              className="gap-1.5"
            >
              <Send className="size-3.5" />
              <span>
                {reviewPlanFirst
                  ? "تجهيز الخطة"
                  : isFollowUp
                    ? "إرسال المتابعة"
                    : "توجيه الفريق"}
              </span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
