import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Presentation } from "lucide-react";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { useEducationTabLabel } from "../education-management/useEducationTabLabel";
import { fetchEducationLookup } from "../education-demo-day/api";
import ConfirmationView from "../education-demo-day/confirmation/ConfirmationView";
import { useDistributionAccess } from "../education-demo-day/distribution-settings/useDistributionAccess";

const DistributionSettingsView = lazy(
  () => import("../education-demo-day/distribution-settings/DistributionSettingsView"),
);

type ConfirmationTab = "QUEUE" | "SETTINGS";

const tabClass = (active: boolean) =>
  `inline-flex h-8 items-center rounded-md px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
    active ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
  }`;

export default function EducationConfirmationPage() {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const [searchParams, setSearchParams] = useSearchParams();
  const distributionAccess = useDistributionAccess();
  const eventsLabel = useEducationTabLabel("demo-day");

  const urlTab = String(searchParams.get("tab") || "").toLowerCase();
  const [activeTab, setActiveTab] = useState<ConfirmationTab>("QUEUE");
  const [distributionDirty, setDistributionDirty] = useState(false);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [branchesLoaded, setBranchesLoaded] = useState(false);

  useEffect(() => {
    if ((urlTab === "settings" || urlTab === "distribution-settings") && distributionAccess.allowed) {
      setActiveTab("SETTINGS");
    } else if (urlTab !== "settings" && urlTab !== "distribution-settings") {
      setActiveTab("QUEUE");
    }
  }, [urlTab, distributionAccess.allowed]);

  useEffect(() => {
    if (activeTab !== "SETTINGS" || branchesLoaded) return;
    let alive = true;
    fetchEducationLookup()
      .then((lookup) => {
        if (!alive) return;
        const list = Array.isArray(lookup?.branches) ? lookup.branches : [];
        setBranches(list.map((b: any) => ({ id: String(b.id), name: String(b.name || b.id) })));
        setBranchesLoaded(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeTab, branchesLoaded]);

  const confirmLeaveSettings = useCallback(() => {
    if (activeTab !== "SETTINGS" || !distributionDirty) return true;
    return window.confirm(
      isEn ? "You have unsaved changes. Leave anyway?" : "فيه تغييرات غير محفوظة. تسيب الصفحة؟",
    );
  }, [activeTab, distributionDirty, isEn]);

  const openQueue = () => {
    if (!confirmLeaveSettings()) return;
    setActiveTab("QUEUE");
    if (searchParams.get("tab")) {
      const next = new URLSearchParams(searchParams);
      next.delete("tab");
      setSearchParams(next, { replace: true });
    }
  };

  const openSettings = () => {
    if (!distributionAccess.allowed) return;
    setActiveTab("SETTINGS");
    const next = new URLSearchParams(searchParams);
    next.set("tab", "settings");
    setSearchParams(next, { replace: true });
  };

  // Two frames hold this page. In the app shell .app-shell-content scrolls, so a second scroll box here
  // would stop the sticky bars; everywhere else <main> is cut off and this box is the one that scrolls.
  return (
    <div
      className={`mx-auto flex h-full min-h-0 w-full max-w-[1600px] flex-1 flex-col gap-3 overflow-y-auto px-2 py-3 pb-24 font-sans sm:p-5 sm:pb-12 lg:p-6 [.app-shell-content_&]:h-auto [.app-shell-content_&]:overflow-visible ${isEn ? "ltr" : "rtl"}`}
      dir={isEn ? "ltr" : "rtl"}
    >
      <EducationPageHeader
        tab="confirmation"
        actions={
          <>
            {distributionAccess.allowed ? (
              <div
                role="tablist"
                aria-label={isEn ? "Confirmation & Follow-up sections" : "أقسام التأكيد والمتابعة"}
                className="flex items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "QUEUE"}
                  onClick={openQueue}
                  className={tabClass(activeTab === "QUEUE")}
                >
                  {isEn ? "Leads" : "الحجوزات"}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "SETTINGS"}
                  aria-label={isEn ? "Distribution settings" : "إعدادات التوزيع"}
                  onClick={openSettings}
                  className={tabClass(activeTab === "SETTINGS")}
                >
                  <span className="sm:hidden">{isEn ? "Settings" : "التوزيع"}</span>
                  <span className="hidden sm:inline">{isEn ? "Distribution settings" : "إعدادات التوزيع"}</span>
                </button>
              </div>
            ) : null}
            <Link
              to="/admin/education/demo-day"
              aria-label={eventsLabel || (isEn ? "Events" : "الفعالية")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Presentation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="hidden sm:inline">{eventsLabel || (isEn ? "Events" : "الفعالية")}</span>
            </Link>
          </>
        }
      />

      {activeTab === "SETTINGS" && distributionAccess.allowed ? (
        <Suspense
          fallback={<div className="h-48 w-full animate-pulse rounded-xl border border-border/70 bg-card" />}
        >
          <DistributionSettingsView
            isEn={isEn}
            branches={branches}
            onDirtyChange={setDistributionDirty}
          />
        </Suspense>
      ) : (
        <ConfirmationView isEn={isEn} />
      )}
    </div>
  );
}
