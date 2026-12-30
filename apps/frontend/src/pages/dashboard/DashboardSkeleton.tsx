import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "../../components/ui/skeleton";

const SURFACE = "overflow-hidden rounded-xl border border-border/70 bg-card";

const SLOW_AFTER_MS = 5_000;

export default function DashboardSkeleton() {
  const { t } = useTranslation();
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="space-y-4 pt-2" aria-label="Loading dashboard">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-8 w-48" />
        <p role="status" className="text-xs text-muted-foreground">{isSlow && t("companyDashboard.errors.slow")}</p>
      </div>
      <Skeleton className="h-9 w-full max-w-md" />
      <div className={SURFACE}>
        <div className="grid grid-cols-2 gap-6 p-4 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="space-y-2">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-7 w-24" />
            </div>
          ))}
        </div>
        <div className="grid gap-6 border-t border-border/70 p-4 lg:grid-cols-3">
          <Skeleton className="h-64 lg:order-1 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
      <Skeleton className="h-56 w-full rounded-xl" />
    </div>
  );
}
