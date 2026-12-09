import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { AgencyActivityTimeline } from "../activity/AgencyActivityTimeline";
import { useAgencyActivity } from "../activity/useAgencyActivity";

interface AgencyClientActivityProps {
  clientId: string;
}

/** سجل نشاط عميل واحد — نفس شكل سجل الطلب جوه صفحة العميل. */
export const AgencyClientActivity: React.FC<AgencyClientActivityProps> = ({ clientId }) => {
  const { items, total, loading, error } = useAgencyActivity({ clientId, limit: 12 });

  return (
    <section className="space-y-2 lg:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-[13px] font-bold text-foreground">
          سجل النشاط
          <span className="rounded-full bg-muted px-1.5 text-[11px] font-bold tabular-nums text-muted-foreground">
            {total.toLocaleString("en-US")}
          </span>
        </h2>
        <Link
          to={`/agency/activity?clientId=${encodeURIComponent(clientId)}`}
          className="flex items-center gap-1 text-[12px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          كل الحركات
          <ArrowLeft className="size-3.5" />
        </Link>
      </div>

      <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
        <AgencyActivityTimeline
          items={items}
          loading={loading}
          error={error}
          showClient={false}
          compact
          emptyText="مفيش حركات مسجلة للعميل ده"
        />
      </div>
    </section>
  );
};

export default AgencyClientActivity;
