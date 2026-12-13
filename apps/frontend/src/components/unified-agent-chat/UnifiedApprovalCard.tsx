import React, { useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronUp, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getAgentToolLabel } from "@/lib/agentLabels";
import type { UnifiedApprovalDraft, UnifiedInstructionSnapshot } from "./types";

const INSTRUCTION_FILE_LABELS: Record<string, string> = {
  SOUL: "الهوية والأسلوب (SOUL)",
  AGENTS: "قواعد التنسيق (AGENTS)",
  TOOLS: "دليل الأدوات (TOOLS)",
  PERSONA: "تعليمات المتجر (PERSONA)",
};

const ARG_LABELS: Record<string, string> = {
  name: "الاسم",
  title: "العنوان",
  product_name: "المنتج",
  order_number: "الطلب",
  new_price: "السعر الجديد",
  price: "السعر",
  quantity: "الكمية",
  status: "الحالة",
  reason: "السبب",
  discount_value: "قيمة الخصم",
  skill_id: "المهارة",
  rule_title: "القاعدة",
};

function describeApproval(tool: string, args: Record<string, unknown>): string {
  const name = String(args.name || args.skill_id || args.rule_title || "").trim();
  const action = String(args.action || "").trim().toLowerCase();

  if (tool === "manage_agent_skill") {
    if (action === "update") return `تعديل مهارة${name ? ` «${name}»` : ""}`;
    if (action === "delete") return `حذف مهارة${name ? ` «${name}»` : ""}`;
    if (action === "revert") return `استرجاع نسخة سابقة${name ? ` لمهارة «${name}»` : ""}`;
    return `إنشاء مهارة${name ? ` «${name}»` : ""}`;
  }
  if (tool === "update_agent_identity") {
    return `تغيير اسم الوكيل${name ? ` إلى «${name}»` : ""}`;
  }
  if (tool === "update_agent_instructions") {
    const target = String(args.target || "").toUpperCase();
    const mode = String(args.mode || "append").toLowerCase();
    const file = INSTRUCTION_FILE_LABELS[target] || target;
    return `${mode === "replace" ? "استبدال" : "إضافة إلى"} ${file}`;
  }
  if (tool === "record_learned_rule") {
    return `تثبيت قاعدة تشغيلية${name ? `: «${name}»` : ""}`;
  }

  const label = getAgentToolLabel(tool);
  const details = Object.entries(ARG_LABELS)
    .map(([key, ar]) => {
      const val = args[key];
      if (val === undefined || val === null || val === "") return "";
      return `${ar}: ${String(val).slice(0, 70)}`;
    })
    .filter(Boolean)
    .slice(0, 3);
  return details.length ? `${label} — ${details.join(" · ")}` : label;
}

interface UnifiedApprovalCardProps {
  approval: UnifiedApprovalDraft;
  busy: boolean;
  currentInstructions?: UnifiedInstructionSnapshot;
  onDecide: (approval: UnifiedApprovalDraft, approved: boolean, reason?: string) => void;
}

export const UnifiedApprovalCard: React.FC<UnifiedApprovalCardProps> = ({
  approval,
  busy,
  currentInstructions,
  onDecide,
}) => {
  const [showDiff, setShowDiff] = useState(true);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectInput, setShowRejectInput] = useState(false);

  const targetKey = String(approval.args.target || "").toUpperCase() as keyof UnifiedInstructionSnapshot;
  const proposedText = String(approval.args.instructions || approval.args.content || "").trim();
  const previousText =
    approval.tool === "update_agent_instructions" && currentInstructions?.[targetKey]
      ? String(currentInstructions[targetKey]).trim()
      : "";

  return (
    <div className="rounded-xl border border-warning/40 bg-warning/5 p-2.5 text-foreground">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold">اقتراح بانتظار الاعتماد</span>
            {approval.tool && (
              <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                {getAgentToolLabel(approval.tool)}
              </Badge>
            )}
            {proposedText && (
              <button
                type="button"
                onClick={() => setShowDiff((v) => !v)}
                className="ms-auto inline-flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <span>{showDiff ? "إخفاء التفاصيل" : "عرض التعديل"}</span>
                {showDiff ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
              </button>
            )}
          </div>

          <p className="break-words text-xs text-foreground/90">
            {describeApproval(approval.tool, approval.args)}
          </p>

          {showDiff && proposedText && (
            <div className="grid grid-cols-1 gap-1.5 pt-0.5">
              {previousText && (
                <div className="rounded-md border border-destructive/25 bg-destructive/5 p-2">
                  <div className="mb-1 text-[10px] font-semibold text-destructive">قبل التعديل</div>
                  <pre className="max-h-20 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] text-muted-foreground">
                    {previousText.slice(0, 600)}
                  </pre>
                </div>
              )}
              <div className="rounded-md border border-primary/25 bg-card p-2">
                <div className="mb-1 text-[10px] font-semibold text-primary">
                  {previousText ? "المقترح الجديد" : "تفاصيل التعديل"}
                </div>
                <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] text-foreground">
                  {proposedText.slice(0, 1200)}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>

      {showRejectInput && (
        <div className="mt-2 flex items-center gap-1.5">
          <input
            type="text"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="اكتب سبب الرفض ليتعلّم منه الوكيل (اختياري)..."
            className="h-7 flex-1 rounded-md border border-border/70 bg-card px-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          className="h-7 gap-1 px-2.5 text-xs active:scale-[0.97]"
          disabled={busy}
          onClick={() => onDecide(approval, true)}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          اعتماد وتنفيذ
        </Button>
        {showRejectInput ? (
          <Button
            size="sm"
            variant="destructive"
            className="h-7 gap-1 px-2.5 text-xs active:scale-[0.97]"
            disabled={busy}
            onClick={() => onDecide(approval, false, rejectReason)}
          >
            <X className="size-3.5" />
            تأكيد الرفض
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2.5 text-xs active:scale-[0.97]"
            disabled={busy}
            onClick={() => setShowRejectInput(true)}
          >
            <X className="size-3.5" />
            رفض
          </Button>
        )}
      </div>
    </div>
  );
};

export default UnifiedApprovalCard;
