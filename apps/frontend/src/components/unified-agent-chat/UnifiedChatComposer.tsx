import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  AtSign,
  Bot,
  FileSpreadsheet,
  FileText,
  Loader2,
  Megaphone,
  Mic,
  MicOff,
  Package,
  Paperclip,
  ShoppingBag,
  Slash,
  Square,
  Truck,
  User,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";
import { classifyAttachmentFile, SUPPORTED_ATTACHMENT_ACCEPT } from "./attachmentKinds";
import { SLASH_COMMANDS } from "./roleStarters";
import type { UnifiedAttachment } from "./types";

interface WebMentionItem {
  kind: "order" | "product" | "customer" | "agent" | "campaign" | "shipment";
  id: string;
  title: string;
  detail: string;
  text: string;
}

const MENTION_META: Record<WebMentionItem["kind"], { label: string; Icon: React.ElementType }> = {
  order: { label: "أوردر", Icon: Package },
  product: { label: "منتج", Icon: ShoppingBag },
  customer: { label: "عميل", Icon: User },
  agent: { label: "وكيل", Icon: Bot },
  campaign: { label: "حملة", Icon: Megaphone },
  shipment: { label: "شحنة", Icon: Truck },
};

function findMentionAt(value: string, caret: number): { start: number; query: string } | null {
  const before = value.slice(0, caret);
  const idx = before.lastIndexOf("@");
  if (idx < 0) return null;
  if (idx > 0 && !/\s/.test(before[idx - 1] ?? "")) return null;
  const query = before.slice(idx + 1);
  if (/[\n\r]/.test(query) || query.length > 40) return null;
  return { start: idx, query };
}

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
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** Thin strip on top of the box: who is being written to, and in which mode. */
  contextBar?: React.ReactNode;
}

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;
// The backend JSON body limit is 15 MB; leave room for the message + metadata.
const MAX_TOTAL_DATA_URL_CHARS = 13 * 1024 * 1024;

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(String(e.target?.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

async function uploadChatVideo(file: File): Promise<{ url?: string; error?: string }> {
  try {
    const formData = new FormData();
    formData.append("media", file);
    const headers = tokenManager.createAuthHeaders() as Record<string, string>;
    delete headers["Content-Type"];
    const res = await fetch(buildApiUrl("upload/media"), {
      method: "POST",
      headers,
      body: formData,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.success) {
      return { error: String(json?.error || json?.message || `تعذر رفع الفيديو (${res.status})`) };
    }
    const relUrl = String(json?.data?.url || "").trim();
    const fullUrl = String(json?.data?.fullUrl || "").trim();
    const resolvedUrl =
      relUrl.startsWith("/") && typeof window !== "undefined" && window.location?.origin?.startsWith("http")
        ? `${window.location.origin}${relUrl}`
        : fullUrl || relUrl;
    if (!resolvedUrl) {
      return { error: "لم يرجع السيرفر رابط الفيديو بعد الرفع" };
    }
    return { url: resolvedUrl };
  } catch (err: any) {
    return { error: err?.message || "فشل الاتصال بالسيرفر أثناء رفع الفيديو" };
  }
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
  contextBar,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const [listening, setListening] = useState(false);
  const [showSlash, setShowSlash] = useState(false);
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [mentionItems, setMentionItems] = useState<WebMentionItem[]>([]);
  const [mentionBusy, setMentionBusy] = useState(false);
  const [mentionCursor, setMentionCursor] = useState(0);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const hasSpeechApi =
    typeof window !== "undefined" &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  useEffect(() => {
    setShowSlash(input.startsWith("/") && !input.includes(" "));
  }, [input]);

  // Expanded @Mentions lookup (agents, products, orders, customers, campaigns, shipments)
  useEffect(() => {
    if (!mention) {
      setMentionItems([]);
      return;
    }
    const q = mention.query.trim();
    if (!q) {
      setMentionItems([]);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(async () => {
      setMentionBusy(true);
      try {
        const headers = tokenManager.createAuthHeaders();
        const safeJson = (url: string) =>
          fetch(buildApiUrl(url), { headers })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
        const [agentsRes, productsRes, ordersRes, customersRes, campaignsRes] = await Promise.all([
          safeJson("ai-sandbox/agents"),
          safeJson(`products?search=${encodeURIComponent(q)}&limit=3`),
          safeJson(`orders-new/simple?search=${encodeURIComponent(q)}&page=1&limit=3`),
          safeJson(`customers?search=${encodeURIComponent(q)}&limit=3`),
          safeJson(`facebook-ads/campaigns?search=${encodeURIComponent(q)}&limit=3`),
        ]);
        if (!alive) return;
        const found: WebMentionItem[] = [];
        const ql = q.toLowerCase();
        const agents = Array.isArray(agentsRes?.agents) ? agentsRes.agents : [];
        for (const a of agents.filter((x: any) => `${x.name || ""} ${x.role || ""}`.toLowerCase().includes(ql)).slice(0, 3)) {
          found.push({ kind: "agent", id: String(a.id), title: String(a.name || a.id), detail: String(a.role || ""), text: `الوكيل «${a.name}»` });
        }
        const prods = Array.isArray(productsRes?.data) ? productsRes.data : Array.isArray(productsRes?.products) ? productsRes.products : [];
        for (const p of prods.slice(0, 3)) {
          found.push({ kind: "product", id: String(p.id), title: String(p.name || p.title || ""), detail: p.price ? `${p.price} ج.م` : "", text: `المنتج «${p.name || p.title}»` });
        }
        const ords = Array.isArray(ordersRes?.data) ? ordersRes.data : [];
        for (const o of ords.slice(0, 3)) {
          const num = String(o.orderNumber || o.id || "");
          found.push({ kind: "order", id: num, title: `أوردر ${num}`, detail: String(o.customerName || ""), text: `الأوردر ${num}` });
          const trk = o.trackingNumber || o.shippingTrackingNumber || o.shipmentId;
          if (trk) {
            found.push({ kind: "shipment", id: String(trk), title: `شحنة ${trk}`, detail: `أوردر ${num}`, text: `الشحنة ${trk}` });
          }
        }
        const custs = Array.isArray(customersRes?.data) ? customersRes.data : Array.isArray(customersRes?.customers) ? customersRes.customers : [];
        for (const c of custs.slice(0, 3)) {
          const name = `${c.firstName || ""} ${c.lastName || ""}`.trim() || c.name || c.phone || "";
          found.push({ kind: "customer", id: String(c.id), title: name, detail: String(c.phone || ""), text: `العميل «${name}»` });
        }
        const camps = Array.isArray(campaignsRes?.campaigns)
          ? campaignsRes.campaigns
          : Array.isArray(campaignsRes?.data)
            ? campaignsRes.data.filter((c: any) => c && (c.campaignId || c.objective || c.adAccountId || c.dailyBudget !== undefined))
            : [];
        for (const c of camps.slice(0, 3)) {
          found.push({ kind: "campaign", id: String(c.id || c.campaignId || ""), title: String(c.name || c.campaignName || "حملة"), detail: String(c.status || ""), text: `الحملة «${c.name || c.campaignName}»` });
        }
        setMentionItems(found);
        setMentionCursor(0);
      } finally {
        if (alive) setMentionBusy(false);
      }
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [mention]);

  const pickMention = (item: WebMentionItem) => {
    if (!mention) return;
    const caret = inputRef?.current?.selectionStart ?? input.length;
    const next = `${input.slice(0, mention.start)}${item.text} ${input.slice(caret)}`;
    setInput(next);
    setMention(null);
    setMentionItems([]);
    inputRef?.current?.focus();
  };

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    let room = MAX_ATTACHMENTS - attachments.length;
    let totalChars = attachments.reduce((sum, item) => sum + (item.dataUrl.startsWith("data:") ? item.dataUrl.length : 0), 0);
    for (const file of Array.from(files)) {
      const classified = classifyAttachmentFile(file);
      if (!classified.ok) {
        if (classified.reason === "legacy_excel") {
          toast.error(`«${file.name}» بصيغة Excel قديمة (.xls) — احفظه بصيغة .xlsx ثم أرفقه`);
        } else if (classified.reason === "legacy_word") {
          toast.error(`«${file.name}» بصيغة Word قديمة (.doc) — احفظه بصيغة .docx ثم أرفقه`);
        } else {
          toast.error("الملفات المدعومة: صور، فيديو (MP4/MOV/WEBM)، صوت، PDF، Excel (xlsx/csv)، Word (docx)");
        }
        continue;
      }
      if (room <= 0) {
        toast.error(`الحد الأقصى ${MAX_ATTACHMENTS} مرفقات في الرسالة الواحدة`);
        break;
      }
      if (classified.type === "video") {
        if (file.size > MAX_VIDEO_BYTES) {
          toast.error(`الفيديو «${file.name}» أكبر من 100 ميجابايت`);
          continue;
        }
        setUploadingMedia(true);
        const uploaded = await uploadChatVideo(file);
        setUploadingMedia(false);
        if (!uploaded.url) {
          toast.error(uploaded.error || `تعذر رفع الفيديو «${file.name}»`);
          continue;
        }
        room -= 1;
        setAttachments((prev) => [
          ...prev,
          {
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: "video",
            mimeType: classified.mimeType,
            name: file.name,
            url: uploaded.url,
            dataUrl: uploaded.url!,
          },
        ]);
        continue;
      }
      if (file.size > MAX_BYTES) {
        toast.error(`الملف «${file.name}» أكبر من 8 ميجابايت`);
        continue;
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

  const toggleVoiceInput = () => {
    if (!hasSpeechApi) return;
    if (listening) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new SpeechRec();
    rec.lang = "ar-EG";
    rec.interimResults = false;
    rec.onresult = (evt: any) => {
      const transcript = evt?.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setInput(input ? `${input} ${transcript}` : transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const filteredCommands = SLASH_COMMANDS.filter(
    (c) => !input.startsWith("/") || c.command.includes(input) || c.label.includes(input.slice(1)),
  );

  const canSend = !sending && !uploadingMedia && (input.trim().length > 0 || attachments.length > 0);

  return (
    <div className="relative space-y-2">
      {/* Expanded @Mentions Picker */}
      {mention && (mentionBusy || mentionItems.length > 0) && (
        <div className="rounded-xl border border-border/70 bg-card p-1 shadow-sm space-y-0.5 max-h-52 overflow-y-auto">
          {mentionBusy && mentionItems.length === 0 ? (
            <p className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              جارٍ البحث في الوكلاء والمنتجات والطلبات والحملات والشحنات…
            </p>
          ) : (
            mentionItems.map((item, idx) => {
              const { label, Icon } = MENTION_META[item.kind];
              return (
                <button
                  key={`${item.kind}:${item.id}`}
                  type="button"
                  onClick={() => pickMention(item)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-xs cursor-pointer",
                    idx === mentionCursor ? "bg-muted text-foreground" : "hover:bg-muted/70 text-foreground/90",
                  )}
                >
                  <Icon className="size-3.5 shrink-0 text-primary" />
                  <span className="truncate font-medium">{item.title}</span>
                  {item.detail && <span className="truncate text-[11px] text-muted-foreground">{item.detail}</span>}
                  <span className="ms-auto shrink-0 rounded bg-muted/80 px-1.5 py-0.5 text-[10px] text-muted-foreground">{label}</span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Slash Command Picker */}
      {showSlash && filteredCommands.length > 0 && (
        <div className="rounded-xl border border-border/70 bg-card p-1 shadow-sm">
          {filteredCommands.map((cmd) => (
            <button
              key={cmd.command}
              type="button"
              onClick={() => {
                setInput(cmd.template);
                setShowSlash(false);
                inputRef?.current?.focus();
              }}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-start text-xs hover:bg-muted cursor-pointer"
            >
              <span className="font-semibold text-primary">{cmd.command}</span>
              <span className="truncate text-muted-foreground">{cmd.label}</span>
            </button>
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-border/70 bg-muted/50 transition-colors focus-within:border-primary/50">
        {contextBar && <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-1.5">{contextBar}</div>}
        <div className={cn("space-y-1.5 rounded-2xl bg-card p-2", contextBar && "border-t border-border/70")}>
          {/* Attachments Strip */}
          {(attachments.length > 0 || uploadingMedia) && (
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
              {uploadingMedia && (
                <div className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-[11px] text-primary">
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>جاري رفع الفيديو…</span>
                </div>
              )}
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
                      {att.type === "video" ? (
                        <Video className="size-3.5 text-primary" />
                      ) : att.type === "audio" ? (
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
            onChange={(e) => {
              setInput(e.target.value);
              setMention(findMentionAt(e.target.value, e.target.selectionStart ?? e.target.value.length));
            }}
            onKeyDown={(e) => {
              if (mention && mentionItems.length > 0 && !e.nativeEvent.isComposing) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setMentionCursor((c) => (c + 1) % mentionItems.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionCursor((c) => (c - 1 + mentionItems.length) % mentionItems.length);
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  const picked = mentionItems[mentionCursor];
                  if (picked) pickMention(picked);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMention(null);
                  return;
                }
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSend) onSend();
              }
            }}
            placeholder={`اكتب رسالة لـ${agentName}… (/ للأوامر، @ لوكيل أو منتج أو أوردر أو حملة أو شحنة)`}
            aria-label={`اكتب رسالة إلى ${agentName}`}
            className="max-h-48 min-h-[56px] resize-none border-0 px-2 py-1.5 leading-relaxed focus-visible:ring-0 dark:bg-transparent"
          />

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
                disabled={uploadingMedia}
                onClick={() => fileRef.current?.click()}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-50"
                title="إرفاق صورة أو فيديو أو صوت أو PDF أو Excel أو Word"
                aria-label="إرفاق ملف"
              >
                <Paperclip className="size-3.5" />
                <span className="hidden sm:inline">إرفاق</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = `${input}${input && !/\s$/.test(input) ? " " : ""}@`;
                  setInput(next);
                  setMention({ start: next.length - 1, query: "" });
                  inputRef?.current?.focus();
                }}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                title="إشارة إلى وكيل أو منتج أو أوردر أو حملة أو شحنة"
                aria-label="إشارة سريعة"
              >
                <AtSign className="size-3.5" />
                <span className="hidden sm:inline">إشارة</span>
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

            <div className="flex shrink-0 items-center gap-1">
              {hasSpeechApi && (
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] transition-colors cursor-pointer",
                    listening
                      ? "bg-destructive/15 text-destructive font-semibold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                  title={listening ? "إيقاف التسجيل الصوتي" : "توجيه صوتي"}
                  aria-label="توجيه صوتي"
                >
                  {listening ? <MicOff className="size-3.5 animate-pulse" /> : <Mic className="size-3.5" />}
                  <span className="hidden sm:inline">{listening ? "يستمع..." : "صوت"}</span>
                </button>
              )}
              {sending ? (
                <Button
                  size="icon"
                  variant="destructive"
                  className="size-9 rounded-full active:scale-[0.97]"
                  onClick={onStop}
                  disabled={stopping}
                  aria-label={stopping ? "جاري الإيقاف..." : "إيقاف"}
                  title={stopping ? "جاري الإيقاف..." : "إيقاف"}
                >
                  <Square className="size-3.5 fill-current" />
                </Button>
              ) : (
                <Button
                  size="icon"
                  className="size-9 rounded-full active:scale-[0.97]"
                  onClick={onSend}
                  disabled={!canSend}
                  aria-label="إرسال"
                  title="إرسال"
                >
                  <ArrowUp className="size-4" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UnifiedChatComposer;
