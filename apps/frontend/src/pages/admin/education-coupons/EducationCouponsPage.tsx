import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, RefreshCw } from "lucide-react";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { CouponsTab } from "../education-payments/CouponsTab";

const EducationCouponsPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const [reloadKey, setReloadKey] = useState(0);
  const [createSignal, setCreateSignal] = useState(0);
  const [count, setCount] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  return (
    <div
      className="h-full min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="mx-auto w-full max-w-[1600px] space-y-4 p-3.5 pb-24 sm:p-5 sm:pb-12 lg:p-6">
        <EducationPageHeader
          tab="coupons"
          count={count}
          actions={
            <>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                aria-label={isEn ? "Refresh" : "تحديث"}
                title={isEn ? "Refresh" : "تحديث"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-9 sm:w-9"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setCreateSignal((s) => s + 1)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{isEn ? "Add code" : "إضافة كود"}</span>
              </button>
            </>
          }
        />
        <CouponsTab
          isEn={isEn}
          reloadKey={reloadKey}
          hideActions
          openCreateSignal={createSignal}
          onCountChange={setCount}
          onLoadingChange={setLoading}
        />
      </div>
    </div>
  );
};

export default EducationCouponsPage;
