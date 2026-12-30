import React, { useState } from "react";
import { Check, ChevronDown, Loader2, ShieldCheck } from "lucide-react";
import { NEVER_AUTOMATIC_TOOLS } from "@/components/approvals/TrustPolicyDialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { approvalDetails, approvalToolLabel, broadcastPreview, describeApproval } from "./approvalDetails";
import { relativeAr } from "./relativeTime";
import type { UnifiedApprovalDraft, UnifiedInstructionSnapshot } from "./types";

interface UnifiedApprovalCardProps {
  approval: UnifiedApprovalDraft;
  busy: boolean;
  currentInstructions?: UnifiedInstructionSnapshot;
  /** Requests for exactly the same thing, decided together with this one. */
  copies?: number;
  /** Absent for a past decision: there is nothing left to decide. */
  onDecide?: (approval: UnifiedApprovalDraft, approved: boolean, reason?: string) => void;
  /** Optional action to create a conditional automatic approval rule for this tool. */
  onAlways?: (approval: UnifiedApprovalDraft) => void;
}

export const UnifiedApprovalCard: React.FC<UnifiedApprovalCardProps> = ({
  approval,
  busy,
  currentInstructions,
  copies = 0,
  onDecide,
  onAlways,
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
  const asked = approval.createdAt ? relativeAr(approval.createdAt) : "";
  const closes = onDecide && approval.expiresAt ? relativeAr(approval.expiresAt) : "";
  const decided = approval.decidedAt ? relativeAr(approval.decidedAt) : "";
  const conflictWarnings = Array.isArray(args["conflict_warnings"])
    ? (args["conflict_warnings"] as Array<{ message?: string }>).filter((w) => w && w.message)
    : [];
  const hasPreview = Boolean(proposedText || (isPatch && oldSnippet) || isRevert);
  const toolLabel = approvalToolLabel(approval.tool, args);
  const title = describeApproval(approval.tool, args);
  // What the text boxes below show; anything else must appear in the list.
  const boxedKeys = isPatch ? (oldSnippet ? ["old_snippet", "new_snippet", "content"] : []) : [proposedKey];
  const preview = broadcastPreview(approval.tool, args);
  const canAutomate = Boolean(onDecide && onAlways && approval.tool && !NEVER_AUTOMATIC_TOOLS.has(approval.tool.toLowerCase()));
  const details = approvalDetails(approval.tool, args, [...boxedKeys, "rationale", "conflict_warnings", "previous_excerpt"]).filter(
    (row) => !(preview?.message && row.label === "الرسالة"),
  );

  return (
    <section className="space-y-3 p-4 text-foreground">
      <div>
        <h3 className="text-[15px] font-semibold leading-snug">{toolLabel}</h3>
        {(asked || closes || decided) && (
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {[asked && `طُلب ${asked}`, closes && `ينتهي ${closes}`, decided && `صدر القرار ${decided}`].filter(Boolean).join("، ")}
          </p>
        )}
      </div>

      {title !== toolLabel && <p className="break-words text-sm">{title}</p>}

      {onDecide && preview?.repeats && (
        <p className="rounded-lg bg-persimmon-tint px-3 py-2 text-sm font-medium text-persimmon-ink">
          إرسال متكرر: يستمر كل {preview.repeats} حتى توقفه
        </p>
      )}
      {onDecide && copies > 0 && (
        <p className="rounded-lg bg-petrol-tint px-3 py-2 text-sm text-foreground">
          {copies + 1} طلبات لنفس الشيء: يُنفَّذ مرة واحدة، ويُغلق الباقي
        </p>
      )}

      {preview?.message && (
        <div>
          <p className="mb-1.5 text-[13px] text-muted-foreground">كما تصل للعميل{preview.named && "، والاسم يتغير لكل عميل"}</p>
          <p className="w-fit max-w-full whitespace-pre-wrap break-words rounded-2xl rounded-es-md bg-petrol-tint px-3.5 py-2.5 text-sm leading-relaxed">
            {preview.message}
          </p>
        </div>
      )}

      {details.length > 0 && (
        <dl className="space-y-2 text-sm">
          {details.map(({ label, value }) => (
            <div key={label + value}>
              <dt className="text-[13px] text-muted-foreground">{label}</dt>
              <dd className={cn("whitespace-pre-wrap break-words", value.length > 400 && "max-h-40 overflow-y-auto")}>
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {rationale && (
        <p className="break-words text-sm">
          <span className="block text-[13px] text-muted-foreground">سبب الوكيل</span>
          {rationale}
        </p>
      )}

      {conflictWarnings.length > 0 && (
        <div className="space-y-1 rounded-lg bg-warning/10 p-3 text-sm text-warning">
          {conflictWarnings.map((warn, idx) => (
            <p key={idx} className="break-words">
              {warn.message}
            </p>
          ))}
        </div>
      )}

      {hasPreview && (
        <button
          type="button"
          onClick={() => setShowDiff((v) => !v)}
          aria-expanded={showDiff}
          className="inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors cursor-pointer hover:text-foreground"
        >
          {showDiff ? "إخفاء النص" : "عرض النص"}
          <ChevronDown className={cn("size-4 transition-transform", showDiff && "rotate-180")} />
        </button>
      )}

      {showDiff && isPatch && oldSnippet && (
        <div className="space-y-2">
          <Snippet label="النص الحالي" tone="old" text={oldSnippet} />
          {newSnippet ? (
            <Snippet label="النص الجديد" tone="new" text={newSnippet} />
          ) : (
            <p className="text-sm text-muted-foreground">سيُحذف هذا المقطع بالكامل من الملف.</p>
          )}
        </div>
      )}

      {showDiff && !isPatch && (proposedText || isRevert) && (
        <div className="space-y-2">
          {previousText && <Snippet label="النص الحالي" tone="old" text={previousText} />}
          {proposedText && (
            <Snippet
              label={isRevert ? "النسخة التي ستُسترجع" : previousText ? "النص الجديد" : "تفاصيل التعديل"}
              tone="new"
              text={proposedText}
            />
          )}
        </div>
      )}

      {onDecide && showRejectInput && (
        <input
          type="text"
          autoFocus
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="سبب الرفض، ليتعلّم منه الوكيل (اختياري)"
          aria-label="سبب الرفض"
          className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm outline-none placeholder:text-muted-foreground focus:border-ring"
        />
      )}

      {onDecide && (
      <>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button size="md" disabled={busy} onClick={() => onDecide(approval, true)}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />}
            {preview?.repeats ? "اعتماد وبدء التكرار" : "اعتماد وتنفيذ"}
          </Button>
          {showRejectInput ? (
            <Button size="md" variant="destructive" disabled={busy} onClick={() => onDecide(approval, false, rejectReason)}>
              تأكيد الرفض
            </Button>
          ) : (
            <Button size="md" variant="outline" disabled={busy} onClick={() => setShowRejectInput(true)}>
              رفض
            </Button>
          )}
        </div>
        {canAutomate && onAlways && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onAlways(approval)}
            className="flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-petrol cursor-pointer disabled:pointer-events-none disabled:opacity-50"
          >
            <ShieldCheck className="size-3.5" />
            اعتمد هذا النوع تلقائيًا ضمن حد…
          </button>
        )}
      </>
      )}
    </section>
  );
};

const Snippet: React.FC<{ label: string; tone: "old" | "new"; text: string }> = ({ label, tone, text }) => (
  <div>
    <p className={cn("mb-1 text-[13px]", tone === "old" ? "text-destructive" : "text-success")}>{label}</p>
    <pre
      className={cn(
        "max-h-44 overflow-y-auto whitespace-pre-wrap break-words rounded-lg p-3 font-sans text-sm",
        tone === "old" ? "bg-destructive/5 text-muted-foreground" : "bg-success/5",
      )}
    >
      {text}
    </pre>
  </div>
);

export default UnifiedApprovalCard;
