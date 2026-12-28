import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Download, RefreshCw } from "lucide-react";
import { downloadStatement, fetchDues, notifyStatementDue, setMemberDiscount } from "./api";
import { StatusPill, formatDate, money } from "./shared";
import type { DuesResponse } from "./types";
import { EducationStatStrip } from "../education-management/EducationStatStrip";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "../education-management/EducationFilterBar";
import { EducationSegments } from "../education-management/EducationSegments";

type RangePreset = "all" | "overdue" | "today" | "7" | "30" | "custom";
type SegmentPreset = Exclude<RangePreset, "custom">;

const isoDay = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export interface CollectTarget {
  enrollmentId?: string;
  groupMemberId?: string;
  studentId?: string;
  packageId?: string;
  label: string;
  remaining: number;
}

interface Props {
  reloadKey: number;
  onCollect: (target: CollectTarget) => void;
}

const DuesTab: React.FC<Props> = ({ reloadKey, onCollect }) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const currency = isEn ? "EGP" : "ج.م";

  const [data, setData] = useState<DuesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [preset, setPreset] = useState<RangePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const range = useMemo(() => {
    switch (preset) {
      case "overdue":
        return { preset: "overdue" as const };
      case "today":
        return { preset: "today" as const };
      case "7":
        return { preset: "7" as const };
      case "30":
        return { preset: "30" as const };
      case "custom":
        return { from: customFrom || undefined, to: customTo || undefined };
      default:
        return {};
    }
  }, [preset, customFrom, customTo]);

  const rangeKey = JSON.stringify(range);
  const windowActive = preset === "custom" ? Boolean(customFrom || customTo) : preset !== "all";

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError("");
    fetchDues(range)
      .then((res) => alive && setData(res))
      .catch((e) => alive && setError(e.message || (isEn ? "Failed to load dues" : "فشل جلب المستحقات")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey, rangeKey]);

  useEffect(() => {
    const cleanup = load();
    return cleanup;
  }, [load]);

  const filteredEnrollments = useMemo(() => {
    const rows = data?.enrollments || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((due) =>
      [due.studentName, due.studentCode, due.packageName, due.subjectName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [data?.enrollments, searchQuery]);

  const filteredGroupRenewals = useMemo(() => {
    const rows = data?.groupRenewals || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((due) =>
      [due.studentName, due.groupName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [data?.groupRenewals, searchQuery]);

  const hasRows = (data?.enrollments.length || 0) > 0 || (data?.groupRenewals.length || 0) > 0;
  const activeCustomCount = (customFrom ? 1 : 0) + (customTo ? 1 : 0);

  const handleFromChange = (value: string) => {
    setCustomFrom(value);
    if (value || customTo) setPreset("custom");
    else if (preset === "custom") setPreset("all");
  };

  const handleToChange = (value: string) => {
    setCustomTo(value);
    if (customFrom || value) setPreset("custom");
    else if (preset === "custom") setPreset("all");
  };

  const exportCsv = () => {
    const escape = (value: unknown) => {
      const text = value === null || value === undefined ? "" : String(value);
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const header = isEn
      ? ["Kind", "Student", "Code", "Group", "Package", "Remaining", "Overdue count", "Overdue amount", "Due today", "In range", "Next due"]
      : ["النوع", "الطالب", "الكود", "المجموعة", "الباقة", "المتبقي", "أقساط متأخرة", "قيمة المتأخر", "مستحق اليوم", "مستحق في الفترة", "أقرب استحقاق"];
    const lines = [header.join(",")];
    for (const row of data?.enrollments || []) {
      lines.push(
        [
          isEn ? "Package" : "باقة",
          row.studentName,
          row.studentCode || "",
          "",
          [row.packageName, row.subjectName].filter(Boolean).join(" / "),
          row.remaining,
          row.overdueCount || 0,
          row.overdueAmount || 0,
          row.dueTodayAmount || 0,
          row.windowAmount || 0,
          row.nextDueDate ? new Date(row.nextDueDate).toISOString().slice(0, 10) : "",
        ].map(escape).join(","),
      );
    }
    for (const row of data?.groupRenewals || []) {
      lines.push(
        [
          isEn ? "Group renewal" : "تجديد مجموعة",
          row.studentName,
          "",
          row.groupName || "",
          `${isEn ? "Fee" : "رسوم"}: ${row.feeAmount} / ${isEn ? "Paid" : "مدفوع"}: ${row.paid}`,
          row.remaining,
          "",
          "",
          "",
          "",
          row.nextRenewalDate ? new Date(row.nextRenewalDate).toISOString().slice(0, 10) : "",
        ].map(escape).join(","),
      );
    }
    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `education-dues-${isoDay(0)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const segmentValue: SegmentPreset = preset === "custom" ? "all" : preset;

  return (
    <div className="space-y-4">
      {error ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
          <span>{error}</span>
          <button type="button" onClick={load} className="inline-flex items-center gap-1 font-semibold">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {isEn ? "Retry" : "إعادة المحاولة"}
          </button>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <EducationStatStrip
          items={[
            {
              key: "enrollments",
              label: isEn ? "Subscriptions" : "الاشتراكات",
              value: money(data?.totals.enrollmentsRemaining),
              unit: currency,
              tone: "warning",
            },
            {
              key: "overdue",
              label: isEn ? "Overdue" : "المتأخرات",
              value: money(data?.totals.overdueAmount || 0),
              unit: currency,
              tone: "danger",
            },
            {
              key: "window",
              label: isEn ? "In window" : "في الفترة",
              value: money(data?.totals.windowAmount || 0),
              unit: currency,
            },
            {
              key: "groups",
              label: isEn ? "Groups" : "المجموعات",
              value: money(data?.totals.groupRenewalsRemaining),
              unit: currency,
              tone: "warning",
            },
          ]}
        />

        <div className="border-t border-border/70">
          <EducationFilterBar
            search={{
              value: searchQuery,
              onChange: setSearchQuery,
              placeholder: isEn ? "Student, package or group" : "طالب، باقة أو مجموعة",
            }}
            activeCount={activeCustomCount}
            onReset={() => {
              setCustomFrom("");
              setCustomTo("");
              if (preset === "custom") setPreset("all");
            }}
            trailing={
              <button
                type="button"
                onClick={exportCsv}
                disabled={!hasRows}
                aria-label={isEn ? "Export CSV" : "تصدير CSV"}
                title={isEn ? "Export CSV" : "تصدير CSV"}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 sm:h-9"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{isEn ? "CSV" : "تصدير CSV"}</span>
              </button>
            }
          >
            <label className="flex min-w-0 flex-col gap-1 lg:block">
              <span className="text-[11px] font-medium text-muted-foreground lg:sr-only">{isEn ? "From" : "من"}</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => handleFromChange(e.target.value)}
                aria-label={isEn ? "From" : "من"}
                title={isEn ? "From" : "من"}
                className={`${EDUCATION_FILTER_FIELD} font-mono tabular-nums`}
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1 lg:block">
              <span className="text-[11px] font-medium text-muted-foreground lg:sr-only">{isEn ? "To" : "إلى"}</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => handleToChange(e.target.value)}
                aria-label={isEn ? "To" : "إلى"}
                title={isEn ? "To" : "إلى"}
                className={`${EDUCATION_FILTER_FIELD} font-mono tabular-nums`}
              />
            </label>
          </EducationFilterBar>
        </div>

        <div className="border-t border-border/70 px-2.5 py-2 sm:px-3">
          <EducationSegments<SegmentPreset>
            label={isEn ? "Due window" : "فترة الاستحقاق"}
            value={segmentValue}
            onChange={(next) => {
              setPreset(next);
              setCustomFrom("");
              setCustomTo("");
            }}
            options={[
              { value: "all", label: isEn ? "All" : "الكل" },
              { value: "overdue", label: isEn ? "Overdue" : "متأخر" },
              { value: "today", label: isEn ? "Today" : "اليوم" },
              { value: "7", label: isEn ? "7 days" : "7 أيام" },
              { value: "30", label: isEn ? "30 days" : "30 يوم" },
            ]}
          />
        </div>

        <section className="border-t border-border/70">
          <header className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/20 px-3 py-2.5 sm:px-4">
            <h3 className="text-xs font-semibold text-foreground sm:text-sm">
              {isEn ? "Package dues" : "مستحقات الباقات"}
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (
                    !window.confirm(
                      isEn
                        ? "Send a WhatsApp statement reminder to every parent with an outstanding balance?"
                        : "إرسال إشعار كشف حساب لكل ولي أمر عليه متبقي؟",
                    )
                  ) {
                    return;
                  }
                  try {
                    const result = await notifyStatementDue({ months: 12 });
                    window.alert(
                      isEn
                        ? `Sent ${result.sent} · skipped ${result.skipped} · failed ${result.failed}`
                        : `تم إرسال ${result.sent} · تخطي ${result.skipped} · فشل ${result.failed}`,
                    );
                    load();
                  } catch (e: unknown) {
                    const msg = e instanceof Error ? e.message : "";
                    window.alert(msg || (isEn ? "Failed to send reminders" : "فشل إرسال الإشعارات"));
                  }
                }}
                className="inline-flex min-h-9 items-center rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted"
              >
                {isEn ? "Statement reminder" : "إشعار المتأخرات"}
              </button>
              {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
            </div>
          </header>

          {!loading && filteredEnrollments.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-muted-foreground">
              {isEn ? "No package dues" : "لا توجد مستحقات باقات"}
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {filteredEnrollments.map((due) => (
                <div key={due.enrollmentId} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">{due.studentName}</span>
                      {due.studentCode ? (
                        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{due.studentCode}</span>
                      ) : null}
                      {due.overdueCount > 0 ? (
                        <StatusPill tone="danger">
                          {isEn ? `${due.overdueCount} overdue` : `${due.overdueCount} قسط متأخر`}
                        </StatusPill>
                      ) : null}
                      {windowActive && (due.windowCount || 0) > 0 ? (
                        <StatusPill tone="warning">
                          {isEn ? `${due.windowCount} in range` : `${due.windowCount} في الفترة`}
                        </StatusPill>
                      ) : null}
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {[due.packageName, due.subjectName].filter(Boolean).join(" · ") || "…"}
                      {due.nextDueDate ? ` · ${isEn ? "next due" : "الاستحقاق"}: ` : ""}
                      {due.nextDueDate ? (
                        <span className="font-mono tabular-nums" dir="ltr">
                          {formatDate(due.nextDueDate)}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:justify-end sm:gap-3">
                    <div className="text-end">
                      <p className="text-[10px] text-muted-foreground">{isEn ? "Remaining" : "المتبقي"}</p>
                      <p className="text-xs font-bold text-warning">
                        <span className="font-mono tabular-nums">{money(due.remaining)}</span>{" "}
                        <span className="font-normal text-muted-foreground">{currency}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await downloadStatement(due.studentId, "pdf");
                        } catch (e: unknown) {
                          const msg = e instanceof Error ? e.message : "";
                          window.alert(msg || (isEn ? "Failed to export statement" : "فشل تصدير كشف الحساب"));
                        }
                      }}
                      className="inline-flex min-h-9 items-center rounded-lg border border-border/70 px-2.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {isEn ? "Statement" : "كشف"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCollect({
                          enrollmentId: due.enrollmentId,
                          studentId: due.studentId,
                          packageId: due.packageId || undefined,
                          label: `${due.studentName}${due.packageName ? ` - ${due.packageName}` : ""}`,
                          remaining: due.remaining,
                        })
                      }
                      className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-[11px] font-semibold text-primary-foreground transition-transform hover:bg-primary/90 active:scale-[0.97]"
                    >
                      {isEn ? "Collect" : "تحصيل"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="border-t border-border/70">
          <header className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/20 px-3 py-2.5 sm:px-4">
            <h3 className="text-xs font-semibold text-foreground sm:text-sm">
              {isEn ? "Group renewals" : "تجديدات المجموعات"}
            </h3>
            {!loading && filteredGroupRenewals.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-warning">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="font-mono tabular-nums">{filteredGroupRenewals.length}</span>
              </span>
            ) : null}
          </header>

          {!loading && filteredGroupRenewals.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-muted-foreground">
              {isEn ? "No group renewals due" : "لا توجد تجديدات مستحقة"}
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {filteredGroupRenewals.map((due) => (
                <div key={due.groupMemberId} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">{due.studentName}</span>
                      <span className="text-[10px] text-muted-foreground">{due.groupName}</span>
                      {due.paymentStatus === "PARTIAL" ? (
                        <StatusPill tone="warning">{isEn ? "Partial" : "جزئي"}</StatusPill>
                      ) : due.paymentStatus === "PAID" ? (
                        <StatusPill tone="success">{isEn ? "Paid" : "مسدد"}</StatusPill>
                      ) : (
                        <StatusPill tone="danger">{isEn ? "Unpaid" : "غير مسدد"}</StatusPill>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      <span>{isEn ? "Fee" : "الرسوم"}: </span>
                      <span className="font-mono tabular-nums">{money(due.feeAmount)}</span>
                      {" · "}
                      <span>{isEn ? "Paid" : "المدفوع"}: </span>
                      <span className="font-mono tabular-nums">{money(due.paid)}</span>
                      {due.discountAmount ? (
                        <>
                          {" · "}
                          <span>{isEn ? "Discount" : "خصم"}: </span>
                          <span className="font-mono tabular-nums">{money(due.discountAmount)}</span>
                        </>
                      ) : null}
                      {due.nextRenewalDate ? (
                        <>
                          {" · "}
                          <span>{isEn ? "renew" : "التجديد"}: </span>
                          <span className="font-mono tabular-nums" dir="ltr">
                            {formatDate(due.nextRenewalDate)}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:justify-end sm:gap-3">
                    <div className="text-end">
                      <p className="text-[10px] text-muted-foreground">{isEn ? "Remaining" : "المتبقي"}</p>
                      <p className="text-xs font-bold text-warning">
                        <span className="font-mono tabular-nums">{money(due.remaining)}</span>{" "}
                        <span className="font-normal text-muted-foreground">{currency}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const input = window.prompt(
                          isEn ? "Standing discount on this member (EGP)" : "خصم دائم على هذا العضو (ج.م)",
                          String(due.discountAmount || 0),
                        );
                        if (input === null) return;
                        const amount = Number(input);
                        if (!Number.isFinite(amount) || amount < 0) {
                          window.alert(isEn ? "Invalid amount" : "قيمة غير صحيحة");
                          return;
                        }
                        try {
                          await setMemberDiscount(due.groupMemberId, amount);
                          load();
                        } catch (e: unknown) {
                          const msg = e instanceof Error ? e.message : "";
                          window.alert(msg || (isEn ? "Failed to apply discount" : "فشل تطبيق الخصم"));
                        }
                      }}
                      className="inline-flex min-h-9 items-center rounded-lg border border-border/70 px-2.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {isEn ? "Discount" : "خصم"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCollect({
                          groupMemberId: due.groupMemberId,
                          label: `${due.studentName} - ${due.groupName}`,
                          remaining: Math.max(0, due.remaining),
                        })
                      }
                      className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-[11px] font-semibold text-primary-foreground transition-transform hover:bg-primary/90 active:scale-[0.97]"
                    >
                      {due.paymentStatus === "PAID" ? (isEn ? "Renew" : "تجديد") : isEn ? "Collect" : "تحصيل"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default DuesTab;
