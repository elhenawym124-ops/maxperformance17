import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { Plus, RefreshCw, Settings2 } from "lucide-react";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { EducationSegments } from "../education-management/EducationSegments";
import { EducationStatStrip } from "../education-management/EducationStatStrip";
import { listPartners } from "./partnersApi";
import { PartnerFormModal } from "./PartnerFormModal";
import { PartnerListView } from "./PartnerListView";
import { PartnerReportView } from "./PartnerReportView";
import { PartnerSettingsModal } from "./PartnerSettingsModal";
import { currencyUnit, money } from "./format";
import type { PartnerKind, PartnerWithBalance } from "./types";

type KindFilter = "ALL" | PartnerKind;
type View = "list" | "report";

const EducationPartnersPage = () => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const unit = currencyUnit(isEn);

  const [partners, setPartners] = useState<PartnerWithBalance[]>([]);
  const [kindFilter, setKindFilter] = useState<KindFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const view: View = searchParams.get("view") === "report" ? "report" : "list";
  const setView = (next: View) =>
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === "report") params.set("view", "report");
      else params.delete("view");
      return params;
    });

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError("");
    listPartners()
      .then((rows) => {
        if (alive) setPartners(rows);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : isEn ? "Failed to load partners" : "تعذر جلب الشركاء");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [isEn]);

  useEffect(() => load(), [load]);

  const counts = useMemo(() => {
    let marketers = 0;
    let schools = 0;
    for (const p of partners) {
      if (p.kind === "SCHOOL") schools += 1;
      else marketers += 1;
    }
    return { all: partners.length, marketers, schools };
  }, [partners]);

  const filtered = useMemo(
    () => (kindFilter === "ALL" ? partners : partners.filter((p) => p.kind === kindFilter)),
    [partners, kindFilter],
  );

  const totals = useMemo(
    () =>
      filtered.reduce(
        (acc, p) => {
          acc.due += Number(p.balance?.due) || 0;
          acc.pending += Number(p.balance?.pending) || 0;
          acc.paid += Number(p.balance?.paid) || 0;
          acc.students += Number(p.balance?.students) || 0;
          return acc;
        },
        { due: 0, pending: 0, paid: 0, students: 0 },
      ),
    [filtered],
  );

  return (
    <div
      className="h-full min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="mx-auto w-full max-w-[1600px] space-y-4 p-3.5 pb-24 sm:p-5 sm:pb-12 lg:p-6">
        <EducationPageHeader
          tab="partners"
          count={filtered.length}
          actions={
            <>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label={isEn ? "Partner settings" : "إعدادات الشركاء"}
                title={isEn ? "Partner settings" : "إعدادات الشركاء"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97] sm:h-9 sm:w-9"
              >
                <Settings2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => load()}
                aria-label={isEn ? "Refresh" : "تحديث"}
                title={isEn ? "Refresh" : "تحديث"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97] sm:h-9 sm:w-9"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{isEn ? "Add partner" : "إضافة شريك"}</span>
              </button>
            </>
          }
        />

        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => load()}
              className="inline-flex h-8 items-center rounded-lg border border-destructive/30 px-2.5 font-semibold transition-colors hover:bg-destructive/10 active:scale-[0.97]"
            >
              {isEn ? "Retry" : "إعادة المحاولة"}
            </button>
          </div>
        ) : null}

        <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="flex items-center gap-2 overflow-x-auto px-2.5 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-3">
            <EducationSegments<View>
              label={isEn ? "View" : "العرض"}
              value={view}
              onChange={setView}
              options={[
                { value: "list", label: isEn ? "Partners" : "الشركاء" },
                { value: "report", label: isEn ? "Report" : "التقرير" },
              ]}
            />
            {view === "list" ? <span className="h-5 w-px shrink-0 bg-border/70" aria-hidden="true" /> : null}
            {view === "list" ? (
              <EducationSegments<KindFilter>
                label={isEn ? "Partner type" : "نوع الشريك"}
                value={kindFilter}
                onChange={setKindFilter}
                options={[
                  {
                    value: "ALL",
                    label: isEn ? "All" : "الكل",
                    count: counts.all,
                  },
                  {
                    value: "MARKETER",
                    label: isEn ? "Marketers" : "المسوقين",
                    count: counts.marketers,
                  },
                  {
                    value: "SCHOOL",
                    label: isEn ? "Schools" : "المدارس",
                    count: counts.schools,
                  },
                ]}
              />
            ) : null}
          </div>

          {view === "report" ? (
            <PartnerReportView isEn={isEn} />
          ) : (
            <>
              <div className="border-t border-border/70">
                <EducationStatStrip
                  items={[
                    {
                      key: "due",
                      label: isEn ? "Due" : "مستحق للصرف",
                      value: money(totals.due),
                      unit,
                      tone: totals.due > 0 ? "warning" : totals.due < 0 ? "danger" : undefined,
                    },
                    {
                      key: "pending",
                      label: isEn ? "Pending" : "معلّق",
                      value: money(totals.pending),
                      unit,
                    },
                    {
                      key: "paid",
                      label: isEn ? "Paid" : "مصروف",
                      value: money(totals.paid),
                      unit,
                    },
                    {
                      key: "students",
                      label: isEn ? "Students" : "الطلاب",
                      value: totals.students,
                    },
                  ]}
                />
              </div>

              <div className="border-t border-border/70">
                {loading ? (
                  <div className="divide-y divide-border/70">
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className="flex animate-pulse items-center justify-between gap-4 px-3.5 py-3 sm:px-4"
                      >
                        <div className="space-y-1.5">
                          <div className="h-3.5 w-36 rounded bg-muted" />
                          <div className="h-3 w-20 rounded bg-muted/70" />
                        </div>
                        <div className="h-3.5 w-24 rounded bg-muted/70" />
                      </div>
                    ))}
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="space-y-3 px-4 py-10 text-center">
                    <p className="text-xs text-muted-foreground">
                      {isEn ? "No partners found" : "لا يوجد شركاء مسجلون"}
                    </p>
                    <button
                      type="button"
                      onClick={() => setFormOpen(true)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{isEn ? "Add partner" : "إضافة شريك"}</span>
                    </button>
                  </div>
                ) : (
                  <PartnerListView partners={filtered} isEn={isEn} />
                )}
              </div>
            </>
          )}
        </section>
      </div>

      <PartnerSettingsModal open={settingsOpen} isEn={isEn} onClose={() => setSettingsOpen(false)} />
      <PartnerFormModal open={formOpen} isEn={isEn} onClose={() => setFormOpen(false)} onSaved={() => load()} />
    </div>
  );
};

export default EducationPartnersPage;
