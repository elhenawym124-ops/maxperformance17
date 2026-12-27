import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { apiClient, type ApiRequestConfig } from "../../services/apiClient";
import { useAiDashboard } from "../../hooks/useAiAdminData";
import { cn } from "@/lib/utils";
import { KeyQuotaAlertBanner } from "./KeyQuotaAlertBanner";

interface Incidents {
  telemetry: { totalIncidents: number };
  toolBlocks: unknown[];
}

const read = async <T,>(path: string, params?: Record<string, string>): Promise<T> => {
  // The row itself says it could not load.
  const config: ApiRequestConfig = { params, _skipErrorToast: true };
  const { data } = await apiClient.get<T & { success: boolean }>(path, config);
  if (!data.success) throw new Error(path);
  return data;
};

const count = (value: number) => value.toLocaleString("en-US");

interface RowProps {
  label: string;
  to: string;
  query: { isError: boolean; isSuccess: boolean };
  value: () => string;
  /** Something here waits for the platform team. */
  alert?: () => boolean;
}

function Row({ label, to, query, value, alert }: RowProps) {
  return (
    <Link to={to} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-muted/30 active:scale-[0.99]">
      <span className="text-sm text-foreground">{label}</span>
      <span className="flex items-center gap-2">
        {query.isError ? (
          <span className="text-xs text-destructive">تعذر التحميل</span>
        ) : query.isSuccess ? (
          <span
            dir="ltr"
            className={cn("font-mono text-sm font-semibold tabular-nums", alert?.() ? "text-destructive" : "text-foreground")}
          >
            {value()}
          </span>
        ) : (
          <span className="h-4 w-10 animate-pulse rounded bg-muted" />
        )}
        <ChevronLeft className="size-4 text-muted-foreground" />
      </span>
    </Link>
  );
}

export default function SuperAdminAiOverview() {
  const keys = useAiDashboard();
  const incidents = useQuery({
    queryKey: ["ai-overview", "incidents"],
    queryFn: () => read<{ data: Incidents }>("/super-admin/ai/incidents", { timeHorizon: "24h", limit: "1" }),
  });
  const review = useQuery({
    queryKey: ["ai-overview", "review"],
    queryFn: () => read<{ pending: number }>("/capability-catalog/pending-count"),
  });
  const requests = useQuery({
    queryKey: ["ai-overview", "requests"],
    queryFn: () => read<{ data: { summary: { submitted: number } } }>("/super-admin/ai/platform-escalations", { limit: "1" }),
  });

  const rows: RowProps[] = [
    {
      label: "المفاتيح الشغالة",
      to: "/super-admin/ai-key-manager",
      query: keys,
      value: () => `${count(keys.data!.active_keys)} / ${count(keys.data!.total_keys)}`,
      alert: () => keys.data!.active_keys === 0,
    },
    {
      label: "طلبات الموديلات اليوم",
      to: "/super-admin/ai-key-logs",
      query: keys,
      value: () => count(keys.data!.requests_today),
    },
    {
      label: "طلبات فشلت اليوم",
      to: "/super-admin/ai-key-logs",
      query: keys,
      value: () => count(keys.data!.failures_today),
      alert: () => keys.data!.failures_today > 0,
    },
    {
      label: "أعطال الأدوات آخر 24 ساعة",
      to: "/super-admin/ai-incidents",
      query: incidents,
      value: () => count(incidents.data!.data.telemetry.totalIncidents),
      alert: () => incidents.data!.data.telemetry.totalIncidents > 0,
    },
    {
      label: "أدوات موقوفة",
      to: "/super-admin/ai-incidents",
      query: incidents,
      value: () => count(incidents.data!.data.toolBlocks.length),
      alert: () => incidents.data!.data.toolBlocks.length > 0,
    },
    {
      label: "أدوات جديدة بانتظار المراجعة",
      to: "/super-admin/ai-hub?tab=review",
      query: review,
      value: () => count(review.data!.pending),
    },
    {
      label: "طلبات منصة بانتظار الرد",
      to: "/super-admin/ai-hub?tab=platform-requests",
      query: requests,
      value: () => count(requests.data!.data.summary.submitted),
      alert: () => requests.data!.data.summary.submitted > 0,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4" dir="rtl">
      <h1 className="text-lg font-semibold tracking-tight text-foreground">الذكاء الاصطناعي</h1>
      <KeyQuotaAlertBanner />
      <div className="divide-y divide-border/70 rounded-xl border border-border/70 bg-card">
        {rows.map((row) => (
          <Row key={row.label} {...row} />
        ))}
      </div>
    </div>
  );
}
