import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coins,
  Layers,
  PackageCheck,
  Wallet,
} from "lucide-react";
import {
  type DashboardData,
  fetchDashboard,
  fmtMoney,
} from "../../shared";
import { type DashboardKpiCardItem } from "../types/dashboardTypes";

export function useDentalDashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchDashboard());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error loading dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const byStatus = data?.byStatus ?? {};
  const topDoctors = data?.topDoctors ?? [];
  const topDebtors = data?.topDebtors ?? [];
  const totalCases = Object.values(byStatus).reduce(
    (a, b) => a + (Number(b) || 0),
    0
  );
  const activeCasesCount =
    data?.activeCasesCount ??
    data?.activeCount ??
    Object.entries(byStatus)
      .filter(([st]) => !["DELIVERED", "CLOSED"].includes(st))
      .reduce((sum, [, cnt]) => sum + (Number(cnt) || 0), 0);

  const cards: DashboardKpiCardItem[] = [
    {
      id: "todayReceived",
      label: "وارد اليوم (مستلم)",
      value: data?.todayReceived ?? "—",
      icon: <PackageCheck className="w-5 h-5" />,
      tone: "text-primary dark:text-primary",
      bg: "bg-primary/10 dark:bg-primary/20",
      tooltip: "عرض الحالات التي تم استلامها وتسجيلها اليوم",
      onClick: () => navigate("/dental-lab/cases?dateRange=received_today"),
    },
    {
      id: "todayDue",
      label: "خارج اليوم (تسليمات اليوم)",
      value: data?.todayDue ?? "—",
      icon: <Clock className="w-5 h-5" />,
      tone: "text-warning dark:text-warning",
      bg: "bg-warning/10 dark:bg-warning/20",
      tooltip: "عرض الحالات المطلوب خروجها وتسليمها اليوم للعيادات",
      onClick: () => navigate("/dental-lab/cases?dateRange=due_today"),
    },
    {
      id: "activeCases",
      label: "الحالات الجارية (نشطة)",
      value: activeCasesCount,
      icon: <Layers className="w-5 h-5" />,
      tone: "text-primary",
      bg: "bg-primary/10 dark:bg-primary/20",
      tooltip: "عرض كافة الحالات قيد التشغيل في المعمل",
      onClick: () => navigate("/dental-lab/cases?tab=ACTIVE"),
    },
    {
      id: "readyCount",
      label: t("dentalLab.dashboard.readyCount"),
      value: data?.readyCount ?? "—",
      icon: <CheckCircle2 className="w-5 h-5" />,
      tone: "text-success dark:text-success",
      bg: "bg-success/10 dark:bg-success/20",
      tooltip: "عرض الحالات الجاهزة للتسليم",
      onClick: () => navigate("/dental-lab/cases?status=READY"),
    },
    {
      id: "overdueCount",
      label: t("dentalLab.dashboard.overdueCount"),
      value: data?.overdueCount ?? "—",
      icon: <AlertTriangle className="w-5 h-5" />,
      tone: "text-destructive dark:text-destructive",
      bg: "bg-destructive/10 dark:bg-destructive/20",
      tooltip: "عرض الحالات المتأخرة عن موعد التسليم",
      onClick: () => navigate("/dental-lab/cases?tab=OVERDUE"),
    },
    {
      id: "revenue",
      label: t("dentalLab.dashboard.collected"),
      value: data?.revenue != null ? `${fmtMoney(data.revenue)} ج.م` : "—",
      icon: <Coins className="w-5 h-5" />,
      tone: "text-success dark:text-success",
      bg: "bg-success/10 dark:bg-success/20",
      tooltip: "عرض الفواتير والتحصيلات",
      onClick: () => navigate("/dental-lab/invoices"),
    },
    {
      id: "outstanding",
      label: t("dentalLab.dashboard.outstanding"),
      value:
        data?.outstanding != null ? `${fmtMoney(data.outstanding)} ج.م` : "—",
      icon: <Wallet className="w-5 h-5" />,
      tone: "text-destructive dark:text-destructive",
      bg: "bg-destructive/10 dark:bg-destructive/20",
      tooltip: "عرض الفواتير المعلقة غير المسددة",
      onClick: () => navigate("/dental-lab/invoices?status=UNPAID"),
    },
  ];

  return {
    data,
    loading,
    error,
    refresh: load,
    cards,
    byStatus,
    topDoctors,
    topDebtors,
    totalCases,
    activeCasesCount,
  };
}
