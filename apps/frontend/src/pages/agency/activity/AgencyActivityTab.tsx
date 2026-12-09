import React from "react";
import { useSearchParams } from "react-router-dom";
import { Clock, History, RotateCw, Users } from "lucide-react";
import { AgencyClient } from "../dashboard/types";
import { AgencyActivityFilters } from "./AgencyActivityFilters";
import { AgencyActivityTimeline } from "./AgencyActivityTimeline";
import { useAgencyActivity } from "./useAgencyActivity";
import { DatePreset } from "./types";

interface AgencyActivityTabProps {
  clients: AgencyClient[];
}

/** سجل نشاط الوكالة المجمّع — كل الحركات على كل العملاء في شاشة واحدة. */
export const AgencyActivityTab: React.FC<AgencyActivityTabProps> = ({ clients }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlClientId = searchParams.get("clientId") || "ALL";

  const [clientId, setClientId] = React.useState(urlClientId);
  const [action, setAction] = React.useState("ALL");
  const [preset, setPreset] = React.useState<DatePreset>("ALL");

  React.useEffect(() => {
    setClientId(urlClientId);
  }, [urlClientId]);

  const handleClientChange = React.useCallback(
    (value: string) => {
      setClientId(value);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value && value !== "ALL") next.set("clientId", value);
          else next.delete("clientId");
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const { items, stats, actions, total, hasMore, loading, loadingMore, error, loadMore, refresh } =
    useAgencyActivity({
      clientId: clientId === "ALL" ? null : clientId,
      action,
      preset,
    });

  const statCells = [
    { label: "إجمالي الحركات", value: stats.total, icon: History, accent: "text-foreground" },
    { label: "حركات اليوم", value: stats.today, icon: Clock, accent: "text-primary" },
    { label: "آخر ٧ أيام", value: stats.week, icon: RotateCw, accent: "text-foreground" },
    { label: "عملاء عليهم حركة", value: stats.clients, icon: Users, accent: "text-success" },
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="grid grid-cols-2 gap-px bg-border/70 sm:grid-cols-4">
        {statCells.map((cell) => {
          const Icon = cell.icon;
          return (
            <div key={cell.label} className="flex items-center justify-between gap-2 bg-card px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-muted-foreground">{cell.label}</p>
                <p className={`text-base font-bold tabular-nums sm:text-lg ${cell.accent}`}>
                  {Number(cell.value || 0).toLocaleString("en-US")}
                </p>
              </div>
              <Icon className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
            </div>
          );
        })}
      </div>

      <div className="border-t border-border/70">
        <AgencyActivityFilters
          clients={clients}
          clientId={clientId}
          onClientChange={handleClientChange}
          actions={actions}
          action={action}
          onActionChange={setAction}
          preset={preset}
          onPresetChange={setPreset}
          onRefresh={refresh}
          loading={loading}
        />
      </div>

      <div className="border-t border-border/70">
        <AgencyActivityTimeline
          items={items}
          loading={loading}
          error={error}
          emptyText={
            clientId === "ALL"
              ? "مفيش حركات مسجلة لسه — أول عملية على أي عميل هتظهر هنا"
              : "مفيش حركات مسجلة للعميل ده"
          }
        />
      </div>

      {hasMore && (
        <div className="border-t border-border/70 px-3 py-2.5">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-border/70 bg-card py-2 text-[12px] font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.99] disabled:opacity-60"
          >
            {loadingMore ? (
              <>
                <RotateCw className="size-3.5 animate-spin text-primary" />
                جاري التحميل…
              </>
            ) : (
              <>
                تحميل حركات أقدم
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  ({items.length} من {total.toLocaleString("en-US")})
                </span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};

export default AgencyActivityTab;
