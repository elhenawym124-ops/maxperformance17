import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Copy, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { EducationSegments } from "../education-management/EducationSegments";
import { EducationStatStrip } from "../education-management/EducationStatStrip";
import { getPartner, setStudentPartner, togglePartner } from "./partnersApi";
import { PartnerFormModal } from "./PartnerFormModal";
import { PayoutModal } from "./PayoutModal";
import { LinkStudentModal } from "./LinkStudentModal";
import { PartnerDetailTabs, type DetailTab } from "./PartnerDetailTabs";
import { PartnerLinksSection } from "./PartnerLinksSection";
import { PartnerLoginSection } from "./PartnerLoginSection";
import { PartnerRequestBar } from "./PartnerRequestBar";
import { contractEndingLabel, contractStatusLabel, currencyUnit, formatDate, kindLabel, money, schoolTypeLabel } from "./format";
import type { PartnerDetail } from "./types";

const SHELL = "h-full min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto font-sans";
const INNER = "mx-auto w-full max-w-[1600px] space-y-4 p-3.5 pb-24 sm:p-5 sm:pb-12 lg:p-6";
const BTN = "inline-flex h-10 items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-60 sm:h-9";

const PartnerDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const unit = currencyUnit(isEn);
  const BackArrow = isEn ? ArrowLeft : ArrowRight;

  const [detail, setDetail] = useState<PartnerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<DetailTab>("students");
  const [editOpen, setEditOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutFromRequest, setPayoutFromRequest] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [unlinkId, setUnlinkId] = useState<string | null>(null);
  const [unlinkReason, setUnlinkReason] = useState("");
  const [unlinking, setUnlinking] = useState(false);

  const load = useCallback(() => {
    if (!id) return () => {};
    let alive = true;
    setLoading(true);
    setError("");
    getPartner(id)
      .then((data) => { if (alive) setDetail(data); })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : isEn ? "Failed to load partner" : "تعذر جلب بيانات الشريك");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id, isEn]);

  useEffect(() => load(), [load]);

  const linkedIds = useMemo(() => new Set((detail?.students ?? []).map((s) => s.id)), [detail?.students]);

  const handleCopyCode = async () => {
    if (!detail) return;
    try {
      await navigator.clipboard.writeText(detail.partner.code);
      toast.success(isEn ? "Code copied" : "تم نسخ الكود");
    } catch {
      toast.error(isEn ? "Failed to copy code" : "تعذر نسخ الكود");
    }
  };

  const handleToggle = async () => {
    if (!detail) return;
    setToggling(true);
    try {
      await togglePartner(detail.partner.id);
      toast.success(isEn ? "Status updated" : "تم تحديث حالة الشريك");
      load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : isEn ? "Failed to update status" : "تعذر تحديث الحالة");
    } finally {
      setToggling(false);
    }
  };

  const handleUnlink = async (studentId: string) => {
    const reason = unlinkReason.trim();
    if (!reason) {
      toast.error(isEn ? "Enter a reason to unlink" : "اكتب سبب إلغاء الربط");
      return;
    }
    setUnlinking(true);
    try {
      await setStudentPartner(studentId, { partnerId: null, reason });
      toast.success(isEn ? "Student unlinked" : "تم إلغاء ربط الطالب");
      setUnlinkId(null);
      setUnlinkReason("");
      load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : isEn ? "Failed to unlink" : "تعذر إلغاء الربط");
    } finally {
      setUnlinking(false);
    }
  };

  const backLink = (
    <Link to="/admin/education/partners" className={`${BTN} gap-1 px-2.5`}>
      <BackArrow className="h-4 w-4" aria-hidden="true" />
      <span>{isEn ? "Back" : "رجوع"}</span>
    </Link>
  );

  if (loading && !detail) {
    return (
      <div className={SHELL} dir={isEn ? "ltr" : "rtl"}>
        <div className={INNER}>
          <div className="h-10 w-48 animate-pulse rounded-lg bg-muted" />
          <div className="h-48 animate-pulse rounded-xl border border-border/70 bg-card" />
        </div>
      </div>
    );
  }

  if (error && !detail) {
    return (
      <div className={SHELL} dir={isEn ? "ltr" : "rtl"}>
        <div className={INNER}>
          <div className="flex items-center gap-2">{backLink}</div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive">
            <span>{error}</span>
            <button type="button" onClick={() => load()} className="inline-flex h-8 items-center rounded-lg border border-destructive/30 px-2.5 font-semibold hover:bg-destructive/10 active:scale-[0.97]">
              {isEn ? "Retry" : "إعادة المحاولة"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!detail) return null;
  const { partner, balance, students, commissions, payouts } = detail;
  const schoolMeta = [schoolTypeLabel(partner.schoolType, isEn), partner.area].filter(Boolean).join(" · ");

  return (
    <div className={SHELL} dir={isEn ? "ltr" : "rtl"}>
      <div className={INNER}>
        <EducationPageHeader
          title={partner.name}
          actions={
            <>
              {backLink}
              <button type="button" onClick={() => setEditOpen(true)} className={BTN}>
                {isEn ? "Edit" : "تعديل"}
              </button>
              <button
                type="button"
                disabled={balance.due <= 0}
                onClick={() => { setPayoutFromRequest(false); setPayoutOpen(true); }}
                className="inline-flex h-10 items-center rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50 sm:h-9"
              >
                {isEn ? "Pay due" : "صرف المستحق"}
              </button>
              <button type="button" disabled={toggling} onClick={() => void handleToggle()} className={BTN}>
                {partner.isActive ? (isEn ? "Pause" : "إيقاف") : isEn ? "Activate" : "تفعيل"}
              </button>
            </>
          }
        />

        <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
          {detail.payoutRequest ? (
            <PartnerRequestBar
              partnerId={partner.id}
              request={detail.payoutRequest}
              isEn={isEn}
              onPay={() => {
                setPayoutFromRequest(true);
                setPayoutOpen(true);
              }}
              onRejected={() => load()}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5 text-xs text-muted-foreground sm:px-4">
            <span className="font-medium text-foreground">
              {kindLabel(partner.kind, isEn)}
              {schoolMeta ? ` · ${schoolMeta}` : ""}
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                partner.isActive ? "border-success/20 bg-success/10 text-success" : "border-border/70 bg-muted text-muted-foreground"
              }`}
            >
              {partner.isActive ? (isEn ? "Active" : "نشط") : isEn ? "Paused" : "موقوف"}
            </span>
            <span className="inline-flex items-center gap-1">
              <span dir="ltr" className="font-mono font-semibold tabular-nums text-foreground">{partner.code}</span>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                aria-label={isEn ? "Copy code" : "نسخ الكود"}
                title={isEn ? "Copy code" : "نسخ الكود"}
                className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
            <span className="text-foreground">
              {partner.commissionType === "PERCENTAGE" ? (
                <span className="font-mono tabular-nums">{partner.commissionValue}%</span>
              ) : (
                <><span className="font-mono tabular-nums">{money(partner.commissionValue)}</span> <span>{isEn ? "EGP / payment" : "ج.م / دفعة"}</span></>
              )}
            </span>
            <span>
              {contractStatusLabel(partner.contractStatus, isEn)}
              {partner.contractStart || partner.contractEnd ? (
                <>
                  {" · "}
                  <span className="font-mono tabular-nums">{formatDate(partner.contractStart)}</span>
                  {" → "}
                  {partner.contractEnd ? <span className="font-mono tabular-nums">{formatDate(partner.contractEnd)}</span> : isEn ? "Open" : "مفتوح"}
                </>
              ) : null}
            </span>
            {contractEndingLabel(partner, isEn) ? (
              <span className="font-medium text-warning">{contractEndingLabel(partner, isEn)}</span>
            ) : null}
            {partner.phone ? <span dir="ltr" className="font-mono tabular-nums text-foreground">{partner.phone}</span> : null}
            {partner.contactName ? <span>{partner.contactName}</span> : null}
          </div>

          <PartnerLinksSection partner={partner} demoDays={detail.demoDays ?? []} isEn={isEn} />
          <PartnerLoginSection key={partner.id} partner={partner} login={detail.login ?? null} isEn={isEn} onChanged={() => load()} />

          <div className="border-t border-border/70">
            <EducationStatStrip
              items={[
                { key: "due", label: isEn ? "Due" : "مستحق للصرف", value: money(balance.due), unit, tone: balance.due > 0 ? "warning" : balance.due < 0 ? "danger" : undefined },
                { key: "pending", label: isEn ? "Pending" : "معلّق", value: money(balance.pending), unit },
                { key: "paid", label: isEn ? "Paid" : "مصروف", value: money(balance.paid), unit },
                { key: "students", label: isEn ? "Students" : "الطلاب", value: balance.students },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-2 overflow-x-auto border-t border-border/70 px-2.5 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-3">
            <EducationSegments<DetailTab>
              label={isEn ? "Partner sections" : "أقسام الشريك"}
              value={tab}
              onChange={setTab}
              options={[
                { value: "students", label: isEn ? "Students" : "الطلاب", count: students.length },
                { value: "commissions", label: isEn ? "Commissions" : "العمولات", count: commissions.length },
                { value: "payouts", label: isEn ? "Payouts" : "الصرفيات", count: payouts.length },
              ]}
            />
            {tab === "students" ? (
              <button
                type="button"
                onClick={() => setLinkOpen(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97]"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isEn ? "Link student" : "ربط طالب"}</span>
              </button>
            ) : null}
          </div>

          <div className="divide-y divide-border/70 border-t border-border/70">
            <PartnerDetailTabs
              tab={tab}
              students={students}
              commissions={commissions}
              payouts={payouts}
              isEn={isEn}
              unlinkId={unlinkId}
              unlinkReason={unlinkReason}
              unlinking={unlinking}
              onToggleUnlink={(studentId) => { setUnlinkId(unlinkId === studentId ? null : studentId); setUnlinkReason(""); }}
              onUnlinkReasonChange={setUnlinkReason}
              onConfirmUnlink={(studentId) => void handleUnlink(studentId)}
              onCancelUnlink={() => { setUnlinkId(null); setUnlinkReason(""); }}
              onOpenLink={() => setLinkOpen(true)}
            />
          </div>
        </section>
      </div>

      <PartnerFormModal open={editOpen} partner={partner} isEn={isEn} onClose={() => setEditOpen(false)} onSaved={() => load()} />
      <PayoutModal
        open={payoutOpen}
        partnerId={partner.id}
        partnerName={partner.name}
        dueAmount={balance.due}
        isEn={isEn}
        defaultMethod={payoutFromRequest ? detail.payoutRequest?.method : undefined}
        account={payoutFromRequest ? detail.payoutRequest?.account : undefined}
        onClose={() => { setPayoutOpen(false); setPayoutFromRequest(false); }}
        onPaid={() => load()}
      />
      <LinkStudentModal open={linkOpen} partnerId={partner.id} linkedStudentIds={linkedIds} isEn={isEn} onClose={() => setLinkOpen(false)} onLinked={() => load()} />
    </div>
  );
};

export default PartnerDetailPage;
