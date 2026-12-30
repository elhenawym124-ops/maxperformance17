import React, { useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronUp, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { cn } from "@/lib/utils";
import { approvalDetails, approvalToolLabel, isToolRequest } from "./approvalDetails";
import { describeApproval } from "./describeApproval";
import { relativeAr } from "./relativeTime";
import type { UnifiedApprovalDraft, UnifiedInstructionSnapshot } from "./types";

interface UnifiedApprovalCardProps {
  approval: UnifiedApprovalDraft;
  busy: boolean;
  currentInstructions?: UnifiedInstructionSnapshot;
  onDecide: (
    approval: UnifiedApprovalDraft,
    approved: boolean,
    reason?: string,
    duration?: "task" | "always",
  ) => void;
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

  const args = approval.args;
  const targetKey = String(args["target"] || "").toUpperCase() as keyof UnifiedInstructionSnapshot;
  const isInstructionEdit = approval.tool === "update_agent_instructions";
  const editMode = String(args["mode"] || "append").toLowerCase();
  const isPatch = isInstructionEdit && editMode === "patch";
  const isRevert = isInstructionEdit && editMode === "revert";
  const oldSnippet = String(args["old_snippet"] || "").trim();
  const newSnippet =
    args["new_snippet"] !== undefined && args["new_snippet"] !== null
      ? String(args["new_snippet"]).trim()
      : String(args["content"] || "").trim();
  const proposedKey = ["instructions", "content", "summary"].find((key) => String(args[key] || "").trim()) ?? "";
  const proposedText = String(args[proposedKey] || "").trim();
  const previousText =
    isInstructionEdit && currentInstructions?.[targetKey]
      ? String(currentInstructions[targetKey]).trim()
      : String(args["previous_excerpt"] || "").trim();
  const rationale = String(args["rationale"] || approval.reason || "").trim();
  const conflictWarnings = Array.isArray(args["conflict_warnings"])
    ? (args["conflict_warnings"] as Array<{ message?: string }>).filter((w) => w && w.message)
    : [];
  const hasPreview = Boolean(proposedText || (isPatch && oldSnippet) || isRevert);
  // The short description names three fields at most; whoever approves must see every one.
  const summary = describeApproval(approval.tool, args);
  const label = getAgentToolLabel(approval.tool);
  const title = summary === label || summary.startsWith(`${label} — `) ? "" : summary;
  const toolRequest = isToolRequest(approval.tool, args);
  const boxedKeys = isPatch ? (oldSnippet ? ["old_snippet", "new_snippet", "content"] : []) : [proposedKey];
  // Avoid printing the same reason twice when the card header already shows rationale/approval.reason.
  const dupReason = rationale && String(args["reason"] || "").trim() === rationale ? ["reason"] : [];
  const details =
    approval.tool === "competitor_save"
      ? []
      : approvalDetails(approval.tool, args, [...boxedKeys, "rationale", "conflict_warnings", "previous_excerpt", ...dupReason]);

  return (
    <div className="rounded-xl border border-warning/40 bg-warning/5 p-2.5 text-foreground">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold">اقتراح بانتظار الاعتماد</span>
            {approval.tool && (
              <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                {approvalToolLabel(approval.tool, args)}
              </Badge>
            )}
            {hasPreview && (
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

          {title && <p className="whitespace-pre-line break-words text-xs text-foreground/90">{title}</p>}

          {details.length > 0 && (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
              {details.map(({ label, value }) => (
                <React.Fragment key={label + value}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className={cn("whitespace-pre-wrap break-words text-foreground", value.length > 400 && "max-h-28 overflow-y-auto")}>
                    <bdi>{value}</bdi>
                  </dd>
                </React.Fragment>
              ))}
            </dl>
          )}

          {rationale && (
            <p className="break-words text-[11px] text-muted-foreground">
              السبب: {rationale}
            </p>
          )}

          {approval.expiresAt && <p className="text-[11px] text-muted-foreground">ينتهي {relativeAr(approval.expiresAt)}</p>}

          {conflictWarnings.length > 0 && (
            <div className="space-y-1 rounded-md border border-warning/40 bg-warning/10 p-2 text-[11px] text-warning">
              {conflictWarnings.map((warn, idx) => (
                <p key={idx} className="break-words">
                  {warn.message}
                </p>
              ))}
            </div>
          )}

          {showDiff && isPatch && oldSnippet && (
            <div className="grid grid-cols-1 gap-1.5 pt-0.5">
              <div className="rounded-md border border-destructive/25 bg-destructive/5 p-2">
                <div className="mb-1 text-[10px] font-semibold text-destructive">− حذف / قبل التعديل</div>
                <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] text-muted-foreground">
                  {oldSnippet}
                </pre>
              </div>
              {newSnippet ? (
                <div className="rounded-md border border-success/30 bg-success/5 p-2">
                  <div className="mb-1 text-[10px] font-semibold text-success">+ البديل الجديد</div>
                  <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] text-foreground">
                    {newSnippet}
                  </pre>
                </div>
              ) : (
                <div className="rounded-md border border-border/70 bg-card px-2 py-1.5 text-[11px] text-muted-foreground">
                  سيتم حذف هذا المقطع بالكامل من الملف.
                </div>
              )}
            </div>
          )}

          {showDiff && !isPatch && (proposedText || isRevert) && (
            <div className="grid grid-cols-1 gap-1.5 pt-0.5">
              {previousText && (
                <div className="rounded-md border border-destructive/25 bg-destructive/5 p-2">
                  <div className="mb-1 text-[10px] font-semibold text-destructive">قبل التعديل</div>
                  <pre className="max-h-20 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] text-muted-foreground">
                    {previousText}
                  </pre>
                </div>
              )}
              {proposedText && (
                <div className="rounded-md border border-primary/25 bg-card p-2">
                  <div className="mb-1 text-[10px] font-semibold text-primary">
                    {isRevert ? "النسخة التي سيتم استرجاعها" : previousText ? "المقترح الجديد" : "تفاصيل التعديل"}
                  </div>
                  <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] text-foreground">
                    {proposedText}
                  </pre>
                </div>
              )}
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
        {toolRequest ? (
          <>
            <Button
              size="sm"
              className="h-7 gap-1 px-2.5 text-xs active:scale-[0.97]"
              disabled={busy}
              onClick={() => onDecide(approval, true, undefined, "task")}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              للمهمة دي بس
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2.5 text-xs active:scale-[0.97]"
              disabled={busy}
              onClick={() => onDecide(approval, true, undefined, "always")}
            >
              <Check className="size-3.5" />
              ضيفها دايمًا
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            className="h-7 gap-1 px-2.5 text-xs active:scale-[0.97]"
            disabled={busy}
            onClick={() => onDecide(approval, true)}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            اعتماد وتنفيذ
          </Button>
        )}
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
