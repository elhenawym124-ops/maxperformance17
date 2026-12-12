import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Eye,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyApproval, AgencyClient } from "./types";
import {
  AgencyEmptyState,
  AgencyFilterBar,
  AgencySurface,
  AgencySurfaceHeader,
  AgencyToneChip,
  ROW,
  Tone,
} from "./ui/AgencySurface";

interface AgencyApprovalsTabProps {
  approvals: AgencyApproval[];
  clients: AgencyClient[];
  onOpenNewApproval: () => void;
  onCopyApprovalLink: (token?: string) => void;
  onShareApprovalWhatsApp: (item: AgencyApproval) => void;
  onSendToClient: (id: string) => void;
  onNewRound: (id: string) => void;
  onDeleteApproval: (id: string) => void;
}

const CHANNELS: Record<string, string> = {
  facebook: "فيسبوك",
  instagram: "إنستجرام",
  tiktok: "تيك توك",
  snapchat: "سناب شات",
  google: "جوجل",
  whatsapp: "واتساب",
};

type Stage = "internal" | "changes" | "approved" | "client";

const stageOf = (status: AgencyApproval["status"]): Stage => {
  const value = String(status).toLowerCase();
  if (value === "internal_review") return "internal";
  if (value === "changes_requested") return "changes";
  if (value === "approved") return "approved";
  return "client";
};

const STAGE_META: Record<Stage, { label: string; tone: Tone }> = {
  internal: { label: "مراجعة داخلية", tone: "primary" },
  client: { label: "بانتظار العميل", tone: "warning" },
  changes: { label: "مطلوب تعديلات", tone: "danger" },
  approved: { label: "معتمد", tone: "success" },
};

const isVideo = (url?: string) => Boolean(url && /\.(mp4|webm|mov|ogg)($|\?)/i.test(url));

export const AgencyApprovalsTab: React.FC<AgencyApprovalsTabProps> = ({
  approvals,
  clients,
  onOpenNewApproval,
  onCopyApprovalLink,
  onShareApprovalWhatsApp,
  onSendToClient,
  onNewRound,
  onDeleteApproval,
}) => {
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const counts = useMemo(() => {
    const base = { all: approvals.length, internal: 0, client: 0, changes: 0, approved: 0 };
    approvals.forEach((item) => {
      base[stageOf(item.status)] += 1;
    });
    return base;
  }, [approvals]);

  const visible = useMemo(
    () => (filter === "all" ? approvals : approvals.filter((item) => stageOf(item.status) === filter)),
    [approvals, filter],
  );

  return (
    <AgencySurface aria-label="موافقات المحتوى">
      <AgencySurfaceHeader
        icon={<CheckCircle2 className="size-4" />}
        title="موافقات المحتوى"
        count={approvals.length}
        actions={
          <Button
            size="sm"
            onClick={onOpenNewApproval}
            className="h-9 text-xs font-black active:scale-[0.97]"
          >
            <Plus className="size-4 ms-1" />
            طلب موافقة
          </Button>
        }
      >
        {approvals.length > 0 && (
          <AgencyFilterBar
            aria-label="تصفية الموافقات بالمرحلة"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "الكل", count: counts.all },
              { value: "internal", label: "مراجعة داخلية", count: counts.internal },
              { value: "client", label: "بانتظار العميل", count: counts.client },
              { value: "changes", label: "تعديلات", count: counts.changes },
              { value: "approved", label: "معتمد", count: counts.approved },
            ]}
          />
        )}
      </AgencySurfaceHeader>

      {visible.length === 0 ? (
        <AgencyEmptyState
          icon={<CheckCircle2 className="size-9" />}
          title={approvals.length === 0 ? "لا توجد طلبات موافقة" : "لا يوجد طلب في هذه المرحلة"}
          action={
            approvals.length === 0 ? (
              <Button onClick={onOpenNewApproval} className="h-10 text-xs font-black">
                <Plus className="size-4 ms-1" />
                إنشاء أول طلب
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setFilter("all")} className="h-10 text-xs font-bold">
                عرض الكل
              </Button>
            )
          }
        />
      ) : (
        <ul role="list" className="divide-y divide-border/60">
          {visible.map((item) => {
            const client = clients.find((entry) => entry.id === item.clientId);
            const stage = stageOf(item.status);
            const meta = STAGE_META[stage];
            const token = item.shareToken || item.publicToken;
            const media = item.mediaUrl;
            const round = Number((item as { round?: number }).round) || 0;
            const open = expanded === item.id;

            return (
              <li key={item.id} className={`${ROW} flex-col gap-0`}>
                <div className="flex items-center gap-3 w-full">
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : item.id)}
                    aria-expanded={open}
                    aria-label={open ? "إغلاق التفاصيل" : "عرض التفاصيل"}
                    className="shrink-0"
                  >
                    {media ? (
                      isVideo(media) ? (
                        <video
                          src={media}
                          muted
                          playsInline
                          className="size-12 rounded-lg object-cover bg-muted"
                        />
                      ) : (
                        <img
                          src={media}
                          alt=""
                          loading="lazy"
                          className="size-12 rounded-lg object-cover bg-muted"
                        />
                      )
                    ) : (
                      <span className="grid place-items-center size-12 rounded-lg bg-muted/60 text-muted-foreground">
                        <Eye className="size-4" aria-hidden="true" />
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : item.id)}
                    aria-expanded={open}
                    className="flex-1 min-w-0 text-start space-y-1"
                  >
                    <span className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-foreground truncate">
                        {item.title}
                      </span>
                      <AgencyToneChip tone={meta.tone}>{meta.label}</AgencyToneChip>
                      {round > 1 && (
                        <span className="text-[10px] font-bold text-muted-foreground">
                          جولة {round}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                      <span className="max-w-[45%] truncate">
                        {client?.name || item.clientName || "عميل"}
                      </span>
                      {item.channel && (
                        <>
                          <span aria-hidden="true" className="hidden sm:inline">·</span>
                          <span className="whitespace-nowrap">
                            {CHANNELS[item.channel] || item.channel}
                          </span>
                        </>
                      )}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onCopyApprovalLink(token)}
                      aria-label="نسخ رابط الموافقة"
                      className="h-10 sm:h-8 w-10 sm:w-8 px-0"
                    >
                      <Copy className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onShareApprovalWhatsApp(item)}
                      aria-label="مشاركة عبر واتساب"
                      className="h-10 sm:h-8 w-10 sm:w-8 px-0 text-success"
                    >
                      <MessageCircle className="size-4" />
                    </Button>
                  </div>
                </div>

                {open && (
                  <div className="w-full pt-3 mt-2 border-t border-border/50 space-y-3">
                    {item.copyText && (
                      <p className="text-xs leading-6 text-foreground/90 whitespace-pre-line line-clamp-4">
                        {item.copyText}
                      </p>
                    )}
                    {item.clientFeedback && (
                      <p className="text-xs leading-6 text-destructive bg-destructive/5 rounded-lg px-2.5 py-2">
                        {item.clientFeedback}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {stage === "internal" && (
                        <Button
                          size="sm"
                          onClick={() => onSendToClient(item.id)}
                          className="h-9 text-[11px] font-bold gap-1"
                        >
                          <Send className="size-3.5" />
                          إرسال للعميل
                        </Button>
                      )}
                      {stage === "changes" && (
                        <Button
                          size="sm"
                          onClick={() => onNewRound(item.id)}
                          className="h-9 text-[11px] font-bold gap-1"
                        >
                          <RefreshCw className="size-3.5" />
                          جولة جديدة
                        </Button>
                      )}
                      {stage !== "internal" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onCopyApprovalLink(token)}
                          className="h-9 text-[11px] font-bold gap-1"
                        >
                          <Copy className="size-3.5" />
                          نسخ رابط العميل
                        </Button>
                      )}
                      {token && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            window.open(
                              `/agency/client-portal/${token}`,
                              "_blank",
                              "noopener,noreferrer",
                            )
                          }
                          className="h-9 text-[11px] font-bold gap-1"
                        >
                          <Eye className="size-3.5" />
                          بوابة العميل
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onDeleteApproval(item.id)}
                        aria-label="أرشفة طلب الموافقة"
                        className="h-9 ms-auto w-9 px-0 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </AgencySurface>
  );
};
