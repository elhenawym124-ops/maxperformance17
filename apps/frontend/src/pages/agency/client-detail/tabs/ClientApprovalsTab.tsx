import React from "react";
import { Copy } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import { formatDayMonth } from "../../dashboard/money";
import { AgencyApproval } from "../../dashboard/types";

interface Props {
  approvals: AgencyApproval[];
  onCopyLink: (token?: string) => void;
}

const CHANNEL_LABEL: Record<string, string> = {
  instagram: "إنستجرام",
  facebook: "فيسبوك",
  tiktok: "تيك توك",
  snapchat: "سناب شات",
  whatsapp: "واتساب",
  youtube: "يوتيوب",
  x: "إكس",
};

const STATUS: Record<string, { label: string; className: string }> = {
  CLIENT_REVIEW: { label: "بانتظار العميل", className: "text-warning" },
  APPROVED: { label: "معتمد", className: "text-success" },
  CHANGES_REQUESTED: { label: "تعديلات مطلوبة", className: "text-destructive" },
  pending: { label: "بانتظار العميل", className: "text-warning" },
  approved: { label: "معتمد", className: "text-success" },
  changes_requested: { label: "تعديلات مطلوبة", className: "text-destructive" },
};

export const ClientApprovalsTab: React.FC<Props> = ({ approvals, onCopyLink }) => (
  <div className="space-y-3">
    <h2 className="text-[14px] font-bold text-foreground">الموافقات والمحتوى ({approvals.length})</h2>
    {approvals.length === 0 ? (
      <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
        مفيش موافقات مرتبطة بالعميل ده
      </p>
    ) : (
      <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
        {approvals.map((approval) => {
          const status = STATUS[approval.status] || { label: approval.status, className: "text-muted-foreground" };
          return (
            <div key={approval.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-foreground">{approval.title}</p>
                <p className="text-[12px] text-muted-foreground">
                  {CHANNEL_LABEL[String(approval.channel || "").toLowerCase()] || approval.channel} ·{" "}
                  <span className={status.className}>{status.label}</span>
                  {approval.deadline ? ` · ${formatDayMonth(approval.deadline)}` : ""}
                </p>
              </div>
              {(approval.shareToken || approval.publicToken) && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[12px] font-semibold"
                  onClick={() => onCopyLink(approval.shareToken || approval.publicToken)}
                >
                  <Copy className="me-1 size-3.5" />
                  نسخ الرابط
                </Button>
              )}
            </div>
          );
        })}
      </div>
    )}
  </div>
);
