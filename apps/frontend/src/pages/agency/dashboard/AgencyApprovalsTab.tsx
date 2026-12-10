import React from "react";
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
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/card";
import { AgencyApproval, AgencyClient } from "./types";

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
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-foreground">موافقات المحتوى والتصاميم</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            شارك رابطاً عاماً مع العميل لمراجعة بوستات وتصاميم الحملة واعتمادها بنقرة واحدة
          </p>
        </div>
        <Button
          type="button"
          onClick={onOpenNewApproval}
          className="h-10 sm:h-9 text-xs font-bold w-full sm:w-auto"
        >
          <Plus className="size-4 ms-1.5" />
          إنشاء طلب موافقة
        </Button>
      </div>

      {approvals.length === 0 ? (
        <div className="text-center py-12 px-4 border border-dashed rounded-2xl bg-muted/10 space-y-3">
          <CheckCircle2 className="size-10 mx-auto text-muted-foreground/40" />
          <p className="text-sm font-bold text-foreground">لا توجد طلبات موافقة حالياً</p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            أنشئ مسودة تصميم أو إعلان وشارك رابطه مع العميل للاعتماد بنقرة واحدة عبر واتساب.
          </p>
          <Button
            type="button"
            size="sm"
            onClick={onOpenNewApproval}
            className="mt-1 h-10 text-xs font-bold"
          >
            <Plus className="size-4 ms-1.5" />
            إنشاء أول طلب موافقة
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {approvals.map((item) => {
            const client = clients.find((c) => c.id === item.clientId);
            const isInternal = item.status === "INTERNAL_REVIEW" || item.status === "internal_review";
            const isApproved = item.status === "APPROVED" || item.status === "approved";
            const isChanges =
              item.status === "CHANGES_REQUESTED" || item.status === "changes_requested";
            const token = item.shareToken || item.publicToken;

            return (
              <Card
                key={item.id}
                className="border-border/60 hover:border-primary/40 transition-all shadow-xs flex flex-col justify-between"
              >
                <CardHeader className="p-3.5 sm:p-5 pb-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge variant="secondary" className="text-[12px] font-bold mb-1">
                        {client?.name || item.clientName || "عميل"}
                      </Badge>
                      <CardTitle className="text-sm font-black text-foreground">
                        {item.title}
                        {Number((item as { round?: number }).round) > 1 && (
                          <span className="ms-1 text-[11px] font-semibold text-muted-foreground">
                            · جولة {Number((item as { round?: number }).round)}
                          </span>
                        )}
                      </CardTitle>
                    </div>
                    <Badge
                      className={`text-[12px] font-bold shrink-0 ${
                        isInternal
                          ? "border-info/30 bg-info/10 text-info"
                          : isApproved
                          ? "bg-success text-white"
                          : isChanges
                          ? "bg-destructive text-white"
                          : "bg-warning text-white"
                      }`}
                    >
                      {isInternal
                        ? "مراجعة داخلية"
                        : isApproved
                        ? "معتمد"
                        : isChanges
                        ? "مطلوب تعديلات"
                        : "بانتظار العميل"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="p-3.5 sm:p-5 pt-0 space-y-2.5 text-xs flex-1">
                  {item.mediaUrl && (
                    <div className="rounded-xl overflow-hidden border border-border/40 max-h-48 bg-muted/20">
                      {item.mediaUrl.match(/\.(mp4|webm|mov|ogg)($|\?)/i) ? (
                        <video
                          src={item.mediaUrl}
                          controls
                          className="w-full h-full max-h-48 object-cover"
                        />
                      ) : (
                        <img
                          src={item.mediaUrl}
                          alt={item.title}
                          className="w-full h-full max-h-48 object-cover"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = "none";
                          }}
                        />
                      )}
                    </div>
                  )}
                  {item.copyText && (
                    <div className="p-2.5 bg-muted/20 rounded-xl text-xs leading-relaxed font-medium">
                      <p className="font-bold text-[12px] text-muted-foreground mb-0.5 uppercase">
                        نص الإعلان (Copy):
                      </p>
                      <p className="line-clamp-3 whitespace-pre-line">{item.copyText}</p>
                    </div>
                  )}
                  {item.clientFeedback && (
                    <div className="p-2.5 bg-destructive/10 border border-destructive/20 text-destructive rounded-xl text-xs">
                      <p className="font-bold text-[12px] mb-0.5">ملاحظات العميل:</p>
                      <p>{item.clientFeedback}</p>
                    </div>
                  )}
                </CardContent>
                <div className="p-3 sm:p-4 pt-2 border-t border-border/40 flex flex-wrap items-center justify-between gap-1.5">
                  {isInternal ? (
                    <Button
                      type="button"
                      size="sm"
                      className="h-9 text-xs font-bold flex-1 min-w-[120px] gap-1"
                      onClick={() => onSendToClient(item.id)}
                    >
                      <Send className="size-3.5 ms-1" />
                      إرسال للعميل
                    </Button>
                  ) : isChanges ? (
                    <Button
                      type="button"
                      size="sm"
                      className="h-9 text-xs font-bold flex-1 min-w-[120px] gap-1"
                      onClick={() => onNewRound(item.id)}
                      title="نسخة معدّلة ترجع للمراجعة الداخلية"
                    >
                      <RefreshCw className="size-3.5 ms-1" />
                      جولة جديدة
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-9 text-xs font-bold flex-1 min-w-[95px]"
                        onClick={() => onCopyApprovalLink(token)}
                      >
                        <Copy className="size-3.5 ms-1" />
                        نسخ الرابط
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-9 px-3 text-xs font-bold bg-success hover:bg-success text-white gap-1"
                        onClick={() => onShareApprovalWhatsApp(item)}
                        title="مشاركة عبر واتساب"
                      >
                        <MessageCircle className="size-3.5 ms-1" />
                        واتساب
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-9 rounded-lg text-primary hover:bg-primary/10"
                        onClick={() => window.open(`/agency/client-portal/${token}`, "_blank")}
                        title="معاينة البوابة"
                      >
                        <Eye className="size-4" />
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-9 rounded-lg text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => onDeleteApproval(item.id)}
                    title="أرشفة طلب الموافقة"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
