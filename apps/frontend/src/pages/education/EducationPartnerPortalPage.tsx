import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Check, Copy, MessageCircle, RefreshCw } from "lucide-react";
import { buildApiUrl } from "../../utils/urlHelper";
import { EducationStatStrip } from "../admin/education-management/EducationStatStrip";
import { EducationSegments } from "../admin/education-management/EducationSegments";
import {
  channelLabel,
  formatDate,
  isCommissionPending,
  kindLabel,
  methodLabel,
  money,
  partnerBookingUrl,
  whatsappShareUrl,
} from "../admin/education-partners/format";
import type { PortalData } from "./partnerPortalTypes";

type PortalTab = "students" | "commissions" | "payouts";

const ICON_BTN =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]";

export default function EducationPartnerPortalPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<PortalTab>("students");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const load = useCallback(async () => {
    if (!token) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setNotFound(false);
    setError(false);
    try {
      const res = await fetch(buildApiUrl(`education/partner-portal/${encodeURIComponent(token)}`));
      if (res.status === 404) {
        setNotFound(true);
        setData(null);
        return;
      }
      const json = (await res.json().catch(() => null)) as
        | { success?: boolean; data?: PortalData }
        | null;
      if (!res.ok || !json?.success || !json.data) {
        setError(true);
        return;
      }
      setData(json.data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      setCopiedKey(key);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey(null);
      }, 2000);
    } catch {
      // Clipboard unavailable in this context
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen overflow-x-hidden bg-background font-sans" dir="rtl">
        <div className="mx-auto w-full max-w-3xl space-y-4 px-3.5 py-5 sm:px-6 sm:py-8">
          <div className="space-y-2">
            <div className="h-3 w-28 animate-pulse rounded bg-muted" />
            <div className="h-7 w-48 animate-pulse rounded bg-muted" />
            <div className="h-3.5 w-40 animate-pulse rounded bg-muted/70" />
          </div>
          <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-card" />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4 font-sans" dir="rtl">
        <p className="text-center text-sm font-medium text-muted-foreground">الرابط غير صالح أو انتهى</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-4 font-sans" dir="rtl">
        <p className="text-center text-sm text-muted-foreground">تعذر تحميل البيانات</p>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>إعادة المحاولة</span>
        </button>
      </div>
    );
  }

  const { companyName, partner, balance, students, commissions, payouts, demoDays } = data;

  return (
    <div className="min-h-screen overflow-x-hidden bg-background font-sans text-foreground" dir="rtl">
      <div className="mx-auto w-full max-w-3xl space-y-4 px-3.5 py-5 pb-12 sm:px-6 sm:py-8">
        <header className="space-y-1">
          {companyName ? <p className="text-xs text-muted-foreground">{companyName}</p> : null}
          <h1 className="text-xl font-bold text-foreground sm:text-2xl">{partner.name}</h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{kindLabel(partner.kind, false)}</span>
            <span aria-hidden="true">·</span>
            {partner.commissionType === "PERCENTAGE" ? (
              <span>
                <span className="font-mono tabular-nums text-foreground">{partner.commissionValue}%</span> من كل دفعة
              </span>
            ) : (
              <span>
                <span className="font-mono tabular-nums text-foreground">{money(partner.commissionValue)}</span> ج.م لكل دفعة
              </span>
            )}
            {!partner.isActive ? (
              <span className="rounded border border-border/70 bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                متوقف
              </span>
            ) : null}
          </div>
        </header>

        <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <EducationStatStrip
            items={[
              {
                key: "due",
                label: "مستحق لك",
                value: money(balance.due),
                unit: "ج.م",
                tone: balance.due > 0 ? "warning" : balance.due < 0 ? "danger" : undefined,
              },
              { key: "pending", label: "معلّق", value: money(balance.pending), unit: "ج.م" },
              { key: "paid", label: "اتصرف لك", value: money(balance.paid), unit: "ج.م" },
              { key: "students", label: "طلابك", value: balance.students },
            ]}
          />

          <div className="space-y-3 border-t border-border/70 px-3.5 py-3 sm:px-4">
            <h2 className="text-xs font-semibold text-foreground">روابطك</h2>

            {partner.couponCode ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">كود الخصم</span>
                <span
                  dir="ltr"
                  className="rounded border border-border/70 bg-muted/40 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-foreground"
                >
                  {partner.couponCode}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy("coupon", partner.couponCode || "")}
                  aria-label="نسخ كود الخصم"
                  title="نسخ كود الخصم"
                  className={ICON_BTN}
                >
                  {copiedKey === "coupon" ? (
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
                {copiedKey === "coupon" ? (
                  <span className="text-[11px] font-medium text-success">تم النسخ</span>
                ) : null}
              </div>
            ) : null}

            {demoDays.length === 0 ? (
              <p className="text-xs text-muted-foreground">لا توجد أيام تجريبية قادمة</p>
            ) : (
              <div className="divide-y divide-border/70 border-t border-border/70">
                {demoDays.map((day) => {
                  const url = partnerBookingUrl(day.id, partner.code, partner.name);
                  const isCopied = copiedKey === day.id;
                  return (
                    <div key={day.id} className="flex items-start justify-between gap-2 py-2.5">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="truncate text-xs font-semibold text-foreground">{day.title}</span>
                          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                            {formatDate(day.scheduledAt)}
                          </span>
                        </div>
                        <p dir="ltr" className="truncate font-mono text-[11px] tabular-nums text-muted-foreground">
                          {url}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isCopied ? (
                          <span className="text-[11px] font-medium text-success">تم النسخ</span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleCopy(day.id, url)}
                          aria-label="نسخ رابط الحجز"
                          title="نسخ رابط الحجز"
                          className={ICON_BTN}
                        >
                          {isCopied ? (
                            <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <a
                          href={whatsappShareUrl(`${day.title}\n${url}`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="مشاركة عبر واتساب"
                          title="مشاركة عبر واتساب"
                          className={ICON_BTN}
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center overflow-x-auto border-t border-border/70 px-2.5 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-3">
            <EducationSegments<PortalTab>
              label="أقسام الصفحة"
              value={tab}
              onChange={setTab}
              options={[
                { value: "students", label: "طلابك", count: students.length },
                { value: "commissions", label: "العمولات", count: commissions.length },
                { value: "payouts", label: "الصرفيات", count: payouts.length },
              ]}
            />
          </div>

          <div className="divide-y divide-border/70 border-t border-border/70">
            {tab === "students" ? (
              students.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-muted-foreground">لا يوجد طلاب بعد</p>
              ) : (
                students.map((st, idx) => (
                  <div key={`${st.firstName}-${st.linkedAt ?? idx}`} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:px-4">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-foreground">{st.firstName}</span>
                        {!st.isActive ? (
                          <span className="rounded border border-border/70 bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            متوقف
                          </span>
                        ) : null}
                      </div>
                      <p className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="font-mono tabular-nums">{formatDate(st.linkedAt)}</span>
                        <span>{channelLabel(st.channel, false)}</span>
                      </p>
                    </div>
                  </div>
                ))
              )
            ) : tab === "commissions" ? (
              commissions.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-muted-foreground">لا توجد عمولات بعد</p>
              ) : (
                commissions.map((c) => {
                  const isDeduction = c.amount < 0;
                  const statusNode =
                    c.status === "PAID" ? (
                      <span className="text-success">اتصرفت</span>
                    ) : isCommissionPending(c) ? (
                      <span className="text-muted-foreground">
                        معلّقة حتى <span className="font-mono tabular-nums">{formatDate(c.availableAt)}</span>
                      </span>
                    ) : (
                      <span className="text-warning">مستحقة</span>
                    );

                  return (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:px-4">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">{c.studentFirstName || "—"}</span>
                          {isDeduction ? (
                            <span className="rounded border border-destructive/20 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                              خصم
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          <span className="font-mono tabular-nums">{formatDate(c.createdAt)}</span>
                          {" · "}
                          {statusNode}
                        </p>
                      </div>
                      <span className={`shrink-0 font-semibold ${isDeduction ? "text-destructive" : "text-foreground"}`}>
                        <span className="font-mono tabular-nums">{money(c.amount)}</span>{" "}
                        <span className="text-[10px] font-normal text-muted-foreground">ج.م</span>
                      </span>
                    </div>
                  );
                })
              )
            ) : payouts.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-muted-foreground">لا توجد صرفيات بعد</p>
            ) : (
              payouts.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:px-4">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium text-foreground">{methodLabel(p.method, false)}</p>
                    <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {formatDate(p.paidAt)}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-foreground">
                    <span className="font-mono tabular-nums">{money(p.amount)}</span>{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">ج.م</span>
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
