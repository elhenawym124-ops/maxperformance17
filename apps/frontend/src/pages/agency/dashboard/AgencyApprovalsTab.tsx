import React, { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  MessageCircle,
  Plus,
  Trash2,
  Undo2,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyApproval, AgencyClient } from "./types";
import { formatDate } from "./format";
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
  onDeleteApproval: (id: string) => void;
  onUpdateStatus: (
    id: string,
    status: "APPROVED" | "CHANGES_REQUESTED" | "CLIENT_REVIEW",
  ) => void;
}

const CHANNELS: Record<string, string> = {
  facebook: "فيسبوك",
  instagram: "إنستجرام",
  tiktok: "تيك توك",
  snapchat: "سناب شات",
  google: "جوجل",
  whatsapp: "واتساب",
};

const normalize = (status: AgencyApproval["status"]) => String(status).toLowerCase();

const statusMeta = (status: AgencyApproval["status"]): { label: string; tone: Tone } => {
  const value = normalize(status);
  if (value === "approved") return { label: "معتمد", tone: "success" };
  if (value === "changes_requested") return { label: "مطلوب تعديلات", tone: "danger" };
  return { label: "بانتظار العميل", tone: "warning" };
};

const isVideo = (url?: string) => Boolean(url && /\.(mp4|webm|mov|ogg)($|\?)/i.test(url));

export const AgencyApprovalsTab: React.FC<AgencyApprovalsTabProps> = ({
  approvals,
  clients,
  onOpenNewApproval,
  onCopyApprovalLink,
  onShareApprovalWhatsApp,
  onDeleteApproval,
  onUpdateStatus,
}) => {
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const counts = useMemo(() => {
    const waiting = approvals.filter((item) => normalize(item.status) === "client_review").length;
    const approved = approvals.filter((item) => normalize(item.status) === "approved").length;
    const changes = approvals.filter(
      (item) => normalize(item.status) === "changes_requested",
    ).length;
    return { all: approvals.length, waiting, approved, changes };
  }, [approvals]);

  const visible = useMemo(
    () =>
      approvals.filter((item) => {
        const value = normalize(item.status);
        if (filter === "waiting") return value === "client_review";
        if (filter === "approved") return value === "approved";
        if (filter === "changes") return value === "changes_requested";
        return true;
      }),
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
            aria-label="تصفية الموافقات"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "الكل", count: counts.all },
              { value: "waiting", label: "بانتظار العميل", count: counts.waiting },
              { value: "changes", label: "تعديلات", count: counts.changes },
              { value: "approved", label: "معتمد", count: counts.approved },
            ]}
          />
        )}
      </AgencySurfaceHeader>

      {visible.length === 0 ? (
        <AgencyEmptyState
          icon={<CheckCircle2 className="size-9" />}
          title={
            approvals.length === 0 ? "لا توجد طلبات موافقة" : "لا يوجد طلب مطابق للتصفية"
          }
          action={
            approvals.length === 0 ? (
              <Button onClick={onOpenNewApproval} className="h-10 text-xs font-black">
                <Plus className="size-4 ms-1" />
                إنشاء أول طلب
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => setFilter("all")}
                className="h-10 text-xs font-bold"
              >
                عرض الكل
              </Button>
            )
          }
        />
      ) : (
        <ul role="list" className="divide-y divide-border/60">
          {visible.map((item) => {
            const client = clients.find((entry) => entry.id === item.clientId);
            const meta = statusMeta(item.status);
            const token = item.shareToken || item.publicToken;
            const media = item.creativeUrl || item.mediaUrl;
            const open = expanded === item.id;
            const feedback = item.clientFeedback;

            return (
              <li key={item.id} className={`${ROW} flex-col gap-0`}>
                <div className="flex items-center gap-3 w-full">
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : item.id)}
                    aria-expanded={open}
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
                    </span>
                    <span className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                      <span className="max-w-[45%] truncate">
                        {client?.name || item.clientName || "عميل"}
                      </span>
                      <span aria-hidden="true" className="hidden sm:inline">·</span>
                      <span className="whitespace-nowrap">
                        {CHANNELS[item.channel] || item.channel}
                      </span>
                      <span aria-hidden="true" className="hidden sm:inline">·</span>
                      <span className="font-mono tabular-nums whitespace-nowrap">
                        {formatDate(item.createdAt)}
                      </span>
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
                    {feedback && (
                      <p className="text-xs leading-6 text-destructive bg-destructive/5 rounded-lg px-2.5 py-2">
                        {feedback}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onUpdateStatus(item.id, "APPROVED")}
                        className="h-9 text-[11px] font-bold gap-1 text-success"
                      >
                        <Check className="size-3.5" />
                        اعتماد
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onUpdateStatus(item.id, "CHANGES_REQUESTED")}
                        className="h-9 text-[11px] font-bold gap-1 text-warning"
                      >
                        <Undo2 className="size-3.5" />
                        طلب تعديل
                      </Button>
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
                        aria-label="حذف طلب الموافقة"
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
