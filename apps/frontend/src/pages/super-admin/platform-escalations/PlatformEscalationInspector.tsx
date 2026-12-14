import {
  Bot,
  CheckCircle2,
  Code2,
  Loader2,
  Rocket,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Badge } from "../../../components/ui/badge";
import { PlatformEscalationItem, VERDICT_META } from "./types";

interface PlatformEscalationInspectorProps {
  selected: PlatformEscalationItem | null;
  busyId: string | null;
  replyDraft: string;
  onReplyDraftChange: (value: string) => void;
  onRetriage: (id: string) => void;
  onDecision: (id: string, nextStatus: string) => void;
}

export function PlatformEscalationInspector({
  selected,
  busyId,
  replyDraft,
  onReplyDraftChange,
  onRetriage,
  onDecision,
}: PlatformEscalationInspectorProps) {
  if (!selected) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-xs text-muted-foreground">
        اختر طلباً لعرض تقييم السوبر أدمن إيجنت وإدارة الرد.
      </div>
    );
  }

  const busy = busyId === selected.id;
  const verdictMeta = selected.ai_triage_verdict
    ? VERDICT_META[selected.ai_triage_verdict]
    : undefined;

  return (
    <div className="overflow-y-auto p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border/60">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-foreground">{selected.title}</h2>
            <span className="text-[11px] font-mono text-muted-foreground">{selected.id}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {selected.companyName || selected.company_id} · الوكيل:{" "}
            {selected.agent_name || selected.agent_role || "غير محدد"}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7.5 text-xs gap-1"
          disabled={busy}
          onClick={() => onRetriage(selected.id)}
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Sparkles className="size-3.5 text-primary" />
          )}
          إعادة تقييم بالإيجنت
        </Button>
      </div>

      <div className="space-y-2 text-xs">
        <div>
          <span className="font-semibold text-foreground">هدف صاحب المتجر: </span>
          <span className="text-muted-foreground">{selected.user_goal}</span>
        </div>
        <div>
          <span className="font-semibold text-foreground">التفاصيل: </span>
          <span className="text-foreground/90 whitespace-pre-wrap">{selected.summary}</span>
        </div>
        {selected.failed_tool && (
          <div className="text-[11px] font-mono text-muted-foreground">
            الأداة المرتبطة: {selected.failed_tool}
          </div>
        )}
        {selected.error_excerpt && (
          <pre
            className="p-2.5 rounded-md border border-border/70 bg-muted/40 text-[11px] font-mono whitespace-pre-wrap break-words"
            dir="ltr"
          >
            {selected.error_excerpt}
          </pre>
        )}
      </div>

      <div className="rounded-lg border border-border/70 bg-muted/20 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <Bot className="size-3.5 text-primary" />
            تقييم السوبر أدمن إيجنت (Read-Only)
          </span>
          {selected.ai_triage_verdict && (
            <span className={`px-2 py-0.5 rounded border text-[11px] ${verdictMeta?.tone || ""}`}>
              {verdictMeta?.label || selected.ai_triage_verdict}
            </span>
          )}
        </div>
        <p className="text-xs text-foreground/90 whitespace-pre-wrap">
          {selected.ai_triage_notes || "لم يتم تشغيل التقييم الذكي بعد."}
        </p>
        {Array.isArray(selected.ai_matched_capabilities) &&
          selected.ai_matched_capabilities.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {selected.ai_matched_capabilities.map((cap) => (
                <Badge key={cap} variant="outline" className="text-[10px] font-mono">
                  {cap}
                </Badge>
              ))}
            </div>
          )}
      </div>

      <div className="space-y-2 pt-2 border-t border-border/60">
        <label className="text-xs font-semibold text-foreground block">
          الرد المعتمد للتاجر (يظهر في أول رد لوكيل المتجر):
        </label>
        <textarea
          rows={3}
          value={replyDraft}
          onChange={(e) => onReplyDraftChange(e.target.value)}
          placeholder="اكتب الرد أو التوضيح أو خطوات الحل لإبلاغ صاحب المتجر..."
          className="w-full rounded-lg border border-border/70 bg-background p-2.5 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            className="h-8 text-xs gap-1"
            disabled={busy}
            onClick={() => onDecision(selected.id, "answered")}
          >
            <CheckCircle2 className="size-3.5" />
            رد بالحل وإبلاغ التاجر
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs gap-1"
            disabled={busy}
            onClick={() => onDecision(selected.id, "confirmed_for_devs")}
          >
            <Code2 className="size-3.5" />
            تأكيد للمطورين
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs gap-1"
            disabled={busy}
            onClick={() => onDecision(selected.id, "shipped")}
          >
            <Rocket className="size-3.5" />
            تم التطوير والإطلاق
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-xs gap-1 text-muted-foreground"
            disabled={busy}
            onClick={() => onDecision(selected.id, "rejected")}
          >
            <XCircle className="size-3.5" />
            إغلاق
          </Button>
        </div>
      </div>
    </div>
  );
}
