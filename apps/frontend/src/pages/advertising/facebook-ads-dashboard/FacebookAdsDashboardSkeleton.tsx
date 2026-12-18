import React from "react";

interface FacebookAdsDashboardSkeletonProps {
  isEn: boolean;
}

const FacebookAdsDashboardSkeleton: React.FC<FacebookAdsDashboardSkeletonProps> = ({
  isEn,
}) => {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-2.5 py-2.5 sm:gap-3 sm:p-4">
      <p className="sr-only" role="status">
        {isEn ? "Loading Meta ads..." : "جاري تحميل إعلانات Meta..."}
      </p>
      <section className="rounded-xl border border-border/70 bg-card p-2.5 sm:p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="h-7 w-32 animate-pulse rounded-lg bg-muted" />
          <div className="h-7 w-40 animate-pulse rounded-full bg-muted" />
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5">
          <div className="h-9 w-44 max-w-[45%] animate-pulse rounded-lg bg-muted" />
          <div className="h-9 w-28 animate-pulse rounded-lg bg-muted" />
        </div>
      </section>
      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/70 bg-border/70 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="bg-card p-3 sm:p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="h-3 w-20 animate-pulse rounded bg-muted" />
              <div className="h-4 w-4 animate-pulse rounded bg-muted" />
            </div>
            <div className="mt-2 h-5 w-24 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </section>
      <div className="h-20 animate-pulse rounded-xl bg-muted/60" />
      <section className="rounded-xl border border-border/70 bg-card p-3">
        <div className="flex items-center gap-2">
          <div className="h-8 w-20 animate-pulse rounded-lg bg-muted" />
          <div className="h-8 w-20 animate-pulse rounded-lg bg-muted" />
          <div className="ms-auto h-8 w-full max-w-xs animate-pulse rounded-lg bg-muted" />
        </div>
        {[0, 1, 2].map((item) => (
          <div key={item} className="mt-3 flex items-center gap-3">
            <div className="h-8 w-8 animate-pulse rounded-full bg-muted" />
            <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
            <div className="h-4 w-16 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </section>
    </div>
  );
};

export default FacebookAdsDashboardSkeleton;
