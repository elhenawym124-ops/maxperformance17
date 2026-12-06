import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Landmark,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type AdminPayoutRequestItem,
  type ThemeDeveloperProfile,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";
import { buildThemeDemoUrl } from "../marketplace/themeDemoUrl";

type ConsoleSection =
  | "REVIEW_QUEUE"
  | "APPROVED"
  | "PUBLISHED"
  | "REJECTED"
  | "DEVELOPERS"
  | "PAYOUTS";

const RELEASE_STATUS_META: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "مسودة", cls: "bg-muted text-muted-foreground" },
  IN_REVIEW: { label: "قيد المراجعة", cls: "bg-amber-50 text-amber-800" },
  CHANGES_REQUESTED: { label: "مطلوب تعديلات", cls: "bg-amber-50 text-amber-800" },
  APPROVED: { label: "معتمد للنشر", cls: "bg-sky-50 text-sky-800" },
  PUBLISHED: { label: "منشور بالمتجر", cls: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "مرفوض", cls: "bg-red-50 text-red-700" },
  YANKED: { label: "تم إيقاف نشره", cls: "bg-muted text-muted-foreground" },
};

const PAYOUT_STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "قيد المراجعة", cls: "bg-amber-50 text-amber-800" },
  APPROVED: { label: "معتمد للتحويل", cls: "bg-sky-50 text-sky-800" },
  PAID: { label: "تم التحويل", cls: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "مرفوض", cls: "bg-red-50 text-red-700" },
};

const DEV_STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "بانتظار التفعيل", cls: "bg-amber-50 text-amber-800" },
  ACTIVE: { label: "مفعّل", cls: "bg-emerald-50 text-emerald-700" },
  SUSPENDED: { label: "موقوف", cls: "bg-red-50 text-red-700" },
};

const STAGES = [
  ["البنية والمميزات", "الأقسام والصفحات الأساسية في theme.json"],
  ["الأداء والحجم", "حجم الحزمة وخلوها من التحذيرات"],
  ["الأمان والسلامة", "التحقق من الروابط ومنع الأكواد غير المصرح بها"],
  ["التصميم وRTL والجوال", "مراجعة الغلاف والصور وتجاوب القالب يدوياً"],
  ["الجاهزية للنشر", "وضوح التسعير وسجل التغييرات والتوافق قبل الإطلاق"],
] as const;

export default function ThemeReviewQueue() {
  const [section, setSection] = useState<ConsoleSection>("REVIEW_QUEUE");
  const [releases, setReleases] = useState<ThemeReleaseRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [developers, setDevelopers] = useState<ThemeDeveloperProfile[]>([]);
  const [devStatusFilter, setDevStatusFilter] = useState<string>("ALL");
  const [payoutRequests, setPayoutRequests] = useState<AdminPayoutRequestItem[]>([]);
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<string>("ALL");
  const [transferRefByReq, setTransferRefByReq] = useState<Record<string, string>>({});
  const [adminNotesByReq, setAdminNotesByReq] = useState<Record<string, string>>({});
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [overrideModel, setOverrideModel] = useState<"FREE" | "ONE_TIME">("FREE");
  const [overridePrice, setOverridePrice] = useState("490");
  const [qaChecksByRelease, setQaChecksByRelease] = useState<
    Record<string, { designUx: boolean; preLaunch: boolean }>
  >({});

  const loadAll = async () => {
    setLoading(true);
    try {
      const [releaseList, devList, payoutList] = await Promise.all([
        themeMarketplaceService.listReleases(),
        themeMarketplaceService.listDevelopers(),
        themeMarketplaceService.listAdminPayoutRequests().catch(() => []),
      ]);
      setReleases(releaseList);
      setDevelopers(devList);
      setPayoutRequests(payoutList);
    } catch {
      toast.error("تعذر تحميل بيانات مراجعة القوالب والمطورين");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const developersByUserId = useMemo(
    () => new Map(developers.map((dev) => [dev.userId, dev])),
    [developers],
  );

  const releaseCountsByStatus = useMemo(
    () => ({
      review: releases.filter((r) => ["IN_REVIEW", "CHANGES_REQUESTED"].includes(r.status)).length,
      approved: releases.filter((r) => r.status === "APPROVED").length,
      published: releases.filter((r) => r.status === "PUBLISHED").length,
      rejected: releases.filter((r) => ["REJECTED", "YANKED"].includes(r.status)).length,
    }),
    [releases],
  );

  const filteredReleases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return releases.filter((r) => {
      if (section === "REVIEW_QUEUE" && !["IN_REVIEW", "CHANGES_REQUESTED"].includes(r.status)) {
        return false;
      }
      if (section === "APPROVED" && r.status !== "APPROVED") return false;
      if (section === "PUBLISHED" && r.status !== "PUBLISHED") return false;
      if (section === "REJECTED" && !["REJECTED", "YANKED"].includes(r.status)) return false;
      if (!q) return true;
      const dev = r.developerId ? developersByUserId.get(r.developerId) : undefined;
      return `${r.slug} ${r.version} ${dev?.displayName ?? ""} ${dev?.slug ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [releases, section, searchQuery, developersByUserId]);

  useEffect(() => {
    if (["REVIEW_QUEUE", "APPROVED", "PUBLISHED", "REJECTED"].includes(section)) {
      const existsInTab = filteredReleases.some((r) => r.id === selectedId);
      if (!existsInTab) {
        setSelectedId(filteredReleases[0]?.id ?? null);
      }
    }
  }, [section, filteredReleases, selectedId]);

  const selected = useMemo(
    () => releases.find((r) => r.id === selectedId) ?? null,
    [releases, selectedId],
  );

  useEffect(() => {
    setOverrideEnabled(false);
    const p = selected?.manifest?.pricing;
    if (p?.pricingModel === "ONE_TIME" && Number(p.monthlyPrice) > 0) {
      setOverrideModel("ONE_TIME");
      setOverridePrice(String(p.monthlyPrice));
    } else {
      setOverrideModel("FREE");
      setOverridePrice("490");
    }
  }, [selected]);

  const selectedDeveloper = useMemo(
    () => (selected?.developerId ? developersByUserId.get(selected.developerId) ?? null : null),
    [selected, developersByUserId],
  );

  const pendingDevelopersCount = useMemo(
    () => developers.filter((d) => d.status === "PENDING").length,
    [developers],
  );

  const pendingPayoutStats = useMemo(() => {
    const open = payoutRequests.filter((p) => ["PENDING", "APPROVED"].includes(p.status));
    return {
      count: open.length,
      totalAmount: open.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    };
  }, [payoutRequests]);

  const filteredDevelopers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return developers.filter((dev) => {
      if (devStatusFilter !== "ALL" && dev.status !== devStatusFilter) return false;
      if (!q) return true;
      return `${dev.displayName} ${dev.slug} ${dev.supportEmail ?? ""}`.toLowerCase().includes(q);
    });
  }, [developers, devStatusFilter, searchQuery]);

  const filteredPayoutRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payoutRequests.filter((reqItem) => {
      if (payoutStatusFilter !== "ALL" && reqItem.status !== payoutStatusFilter) return false;
      if (!q) return true;
      return `${reqItem.developerName} ${reqItem.developerSlug} ${reqItem.accountNumber} ${reqItem.id}`
        .toLowerCase()
        .includes(q);
    });
  }, [payoutRequests, payoutStatusFilter, searchQuery]);

  const updateDeveloper = async (userId: string, action: "approve" | "reject") => {
    setBusy(true);
    try {
      const updated =
        action === "approve"
          ? await themeMarketplaceService.approveDeveloper(userId)
          : await themeMarketplaceService.rejectDeveloper(userId);
      setDevelopers((current) =>
        current.map((developer) =>
          developer.userId === userId ? { ...developer, ...updated } : developer,
        ),
      );
      toast.success(action === "approve" ? "تم تفعيل حساب المطور" : "تم إيقاف حساب المطور");
    } catch {
      toast.error("تعذر تحديث حالة المطور");
    } finally {
      setBusy(false);
    }
  };

  const handlePayoutAction = async (
    item: AdminPayoutRequestItem,
    status: "APPROVED" | "PAID" | "REJECTED",
  ) => {
    const transferReference = (transferRefByReq[item.id] ?? "").trim();
    const adminNotes = (adminNotesByReq[item.id] ?? "").trim();
    if (status === "PAID" && !transferReference) {
      toast.error("أدخل رقم مرجع التحويل أولاً قبل التأكيد كمدفوع");
      return;
    }
    setBusy(true);
    try {
      const updated = await themeMarketplaceService.updateAdminPayoutRequest(
        item.developerUserId,
        item.id,
        { status, transferReference, adminNotes },
      );
      setPayoutRequests((current) =>
        current.map((reqItem) =>
          reqItem.id === item.id ? { ...reqItem, ...updated } : reqItem,
        ),
      );
      toast.success("تم تحديث حالة طلب السحب");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر تحديث طلب السحب");
    } finally {
      setBusy(false);
    }
  };

  const refreshReleases = async () => {
    const all = await themeMarketplaceService.listReleases();
    setReleases(all);
  };

  const actOnRelease = async (
    fn: () => Promise<unknown>,
    success: string,
    options?: { requireNotes?: boolean },
  ) => {
    if (!selected) return;
    if (options?.requireNotes && !notes.trim()) {
      toast.error("اكتب سبب القرار أو التعديلات المطلوبة في خانة الملاحظات أولاً");
      return;
    }
    setBusy(true);
    try {
      await fn();
      toast.success(success);
      setNotes("");
      await refreshReleases();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر تنفيذ الإجراء");
    } finally {
      setBusy(false);
    }
  };

  const yankPublished = async () => {
    if (!selected) return;
    if (
      !window.confirm(
        `هل تريد إيقاف نشر القالب ${selected.slug} (v${selected.version}) وسحبه من المتجر العام؟`,
      )
    ) {
      return;
    }
    await actOnRelease(
      () => themeMarketplaceService.yankAdminRelease(selected.id),
      "تم إيقاف نشر القالب وسحبه من المتجر",
    );
  };

  const preview = async () => {
    if (!selected) return;
    const previewWindow = window.open("", "_blank");
    setBusy(true);
    try {
      const { token } = await themeMarketplaceService.createPreviewToken(selected.id);
      const url = buildThemeDemoUrl({
        themeId: selected.slug,
        releaseId: selected.id,
        previewToken: token,
      });
      if (previewWindow) {
        previewWindow.opener = null;
        previewWindow.location.href = url;
      } else {
        window.location.assign(url);
      }
    } catch {
      previewWindow?.close();
      toast.error("تعذر فتح معاينة القالب");
    } finally {
      setBusy(false);
    }
  };

  const gate = selected?.gateReport;
  const currentChecks = selected
    ? qaChecksByRelease[selected.id] ?? {
        designUx: ["APPROVED", "PUBLISHED"].includes(selected.status),
        preLaunch: ["APPROVED", "PUBLISHED"].includes(selected.status),
      }
    : { designUx: false, preLaunch: false };

  const stageStatus = (index: number) => {
    if (!gate) return "pending";
    if (index === 0 || index === 2) return gate.valid ? "pass" : "fail";
    if (index === 1) return gate.warnings.length === 0 ? "pass" : "warn";
    if (index === 3) return currentChecks.designUx ? "pass" : "pending";
    if (index === 4) return currentChecks.preLaunch ? "pass" : "pending";
    return "pending";
  };

  const toggleQaCheck = (field: "designUx" | "preLaunch") => {
    if (!selected) return;
    setQaChecksByRelease((prev) => ({
      ...prev,
      [selected.id]: {
        ...currentChecks,
        [field]: !currentChecks[field],
      },
    }));
  };

  const isThemesSection = ["REVIEW_QUEUE", "APPROVED", "PUBLISHED", "REJECTED"].includes(
    section,
  );

  const navTabs: Array<{ id: ConsoleSection; label: string; count: number; highlight?: boolean }> = [
    {
      id: "REVIEW_QUEUE",
      label: "طابور المراجعة",
      count: releaseCountsByStatus.review,
      highlight: releaseCountsByStatus.review > 0,
    },
    { id: "APPROVED", label: "معتمد للنشر", count: releaseCountsByStatus.approved },
    { id: "PUBLISHED", label: "منشور بالمتجر", count: releaseCountsByStatus.published },
    { id: "REJECTED", label: "مرفوض / مسحوب", count: releaseCountsByStatus.rejected },
    {
      id: "DEVELOPERS",
      label: "المطورون",
      count: developers.length,
      highlight: pendingDevelopersCount > 0,
    },
    {
      id: "PAYOUTS",
      label: "طلبات السحب",
      count: payoutRequests.length,
      highlight: pendingPayoutStats.count > 0,
    },
  ];

  return (
    <div dir="rtl" className="space-y-5">
      <div className="rounded-xl bg-petrol px-6 py-5 text-white">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="text-base font-semibold tracking-tight">
              إدارة شركاء وقوالب MaxP{" "}
              <span className="font-normal text-white/60">Partners Review Console</span>
            </div>
            <p className="mt-1 text-xs text-white/75">
              مراجعة القوالب، تسعيرها ونشرها، اعتماد المطورين، وتسوية طلبات السحب المالية.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/super-admin/storefront-themes"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20"
            >
              <span>كتالوج قوالب المتاجر</span>
              <ExternalLink className="size-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading || busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 px-3 py-1.5 text-xs text-white hover:bg-white/10 disabled:opacity-60"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        <nav className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-white/15 pt-4 text-xs">
          {navTabs.map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 transition-colors ${
                  active
                    ? "bg-white font-semibold text-petrol shadow-sm"
                    : "text-white/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    active
                      ? "bg-petrol/10 text-petrol"
                      : tab.highlight
                        ? "bg-amber-400 text-neutral-950 font-semibold"
                        : "bg-white/15 text-white"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <div className="text-xs text-muted-foreground">قوالب بانتظار المراجعة</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {releaseCountsByStatus.review}
          </div>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <div className="text-xs text-muted-foreground">إصدارات منشورة للمتاجر</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {releaseCountsByStatus.published}
          </div>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>مطورون بانتظار التفعيل</span>
            <Users className="size-4 text-muted-foreground" />
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {pendingDevelopersCount}{" "}
            <span className="text-xs font-normal text-muted-foreground">من {developers.length}</span>
          </div>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>طلبات سحب مفتوحة</span>
            <Landmark className="size-4 text-emerald-600" />
          </div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {pendingPayoutStats.totalAmount} ج.م{" "}
            <span className="text-xs font-normal text-muted-foreground">
              ({pendingPayoutStats.count})
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isThemesSection
                ? "بحث باسم القالب، الإصدار، أو المطور..."
                : section === "DEVELOPERS"
                  ? "بحث باسم المطور أو البريد..."
                  : "بحث باسم المطور، رقم الطلب، أو رقم الحساب..."
            }
            className="h-9 w-full rounded-lg border border-border/70 bg-background ps-9 pe-3 text-xs outline-none"
          />
        </div>

        {section === "DEVELOPERS" && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(
              [
                ["ALL", "الكل"],
                ["PENDING", "بانتظار التفعيل"],
                ["ACTIVE", "مفعّل"],
                ["SUSPENDED", "موقوف"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDevStatusFilter(id)}
                className={`rounded-lg px-3 py-1.5 ${
                  devStatusFilter === id
                    ? "bg-petrol font-medium text-white"
                    : "border border-border/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {section === "PAYOUTS" && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(
              [
                ["ALL", "الكل"],
                ["PENDING", "قيد المراجعة"],
                ["APPROVED", "معتمد للتحويل"],
                ["PAID", "تم التحويل"],
                ["REJECTED", "مرفوض"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPayoutStatusFilter(id)}
                className={`rounded-lg px-3 py-1.5 ${
                  payoutStatusFilter === id
                    ? "bg-petrol font-medium text-white"
                    : "border border-border/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {isThemesSection && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3 text-sm font-semibold">
              <span>القوالب ({filteredReleases.length})</span>
            </div>
            {loading ? (
              <div className="p-6 text-sm text-muted-foreground">جارٍ التحميل…</div>
            ) : filteredReleases.length === 0 ? (
              <div className="p-6 text-sm text-muted-foreground">لا توجد إصدارات في هذا القسم.</div>
            ) : (
              <div className="max-h-[680px] overflow-y-auto divide-y divide-border/70">
                {filteredReleases.map((r) => {
                  const statusMeta = RELEASE_STATUS_META[r.status] ?? {
                    label: r.status,
                    cls: "bg-muted text-muted-foreground",
                  };
                  const dev = r.developerId ? developersByUserId.get(r.developerId) : undefined;
                  const pricing = r.manifest?.pricing;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedId(r.id)}
                      className={`block w-full px-4 py-3 text-right text-sm transition-colors ${
                        r.id === selectedId ? "bg-muted/50" : "hover:bg-muted/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium" dir="ltr">
                          {r.slug}
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>
                          <span dir="ltr">v{r.version}</span>
                          {dev ? ` · ${dev.displayName}` : " · رسمي"}
                        </span>
                        <span>
                          {pricing?.pricingModel === "ONE_TIME" && Number(pricing.monthlyPrice) > 0
                            ? `${pricing.monthlyPrice} ج.م`
                            : "مجاني"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-5">
            {!selected ? (
              <div className="py-16 text-center text-sm text-muted-foreground">
                اختر إصداراً من القائمة لمعاينة تفاصيله واتخاذ القرار.
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-semibold" dir="ltr">
                        {selected.slug}
                      </h1>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] ${
                          (RELEASE_STATUS_META[selected.status] ?? {
                            label: selected.status,
                            cls: "bg-muted text-muted-foreground",
                          }).cls
                        }`}
                      >
                        {(RELEASE_STATUS_META[selected.status] ?? { label: selected.status }).label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      الإصدار <span dir="ltr">v{selected.version}</span> ·{" "}
                      {selected.createdAt
                        ? `تم الرفع في ${new Date(selected.createdAt).toLocaleDateString("ar-EG")}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    {selected.status === "PUBLISHED" && (
                      <Link
                        to={`/themes/${encodeURIComponent(selected.slug)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-3 py-1.5 text-xs hover:bg-muted/40"
                      >
                        <span>عرض في المتجر</span>
                        <ExternalLink className="size-3.5" />
                      </Link>
                    )}
                    <div className="text-end">
                      <div className="text-2xl font-semibold tabular-nums">{gate?.score ?? "—"}</div>
                      <div className="text-[11px] text-muted-foreground">درجة الفحص الآلي</div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-lg border border-border/70 bg-muted/20 p-4 text-xs sm:grid-cols-3">
                  <div>
                    <div className="text-muted-foreground">المطوّر المرسل</div>
                    <div className="mt-1 font-medium text-foreground">
                      {selectedDeveloper ? (
                        selectedDeveloper.status === "ACTIVE" ? (
                          <Link
                            to={`/themes/developers/${encodeURIComponent(selectedDeveloper.slug)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 hover:underline"
                          >
                            <span>{selectedDeveloper.displayName}</span>
                            <ExternalLink className="size-3" />
                          </Link>
                        ) : (
                          <span>
                            {selectedDeveloper.displayName} ({selectedDeveloper.status})
                          </span>
                        )
                      ) : (
                        "فريق MaxP الرسمي"
                      )}
                    </div>
                    {selectedDeveloper?.supportEmail && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground" dir="ltr">
                        {selectedDeveloper.supportEmail}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="text-muted-foreground">التصنيف</div>
                    <div className="mt-1 font-medium text-foreground">
                      {selected.manifest?.category || "غير محدد"}
                    </div>
                  </div>

                  <div>
                    <div className="text-muted-foreground">التسعير المقترح</div>
                    <div className="mt-1 font-medium text-foreground">
                      {selected.manifest?.pricing?.pricingModel === "ONE_TIME" &&
                      Number(selected.manifest.pricing.monthlyPrice) > 0
                        ? `${selected.manifest.pricing.monthlyPrice} ج.م (شراء لمرة واحدة)`
                        : "مجاني (FREE)"}
                    </div>
                  </div>
                </div>

                {(selected.changelog ||
                  selected.reviewNotes ||
                  (selected.manifest?.highlights && selected.manifest.highlights.length > 0)) && (
                  <div className="space-y-2 rounded-lg border border-border/70 p-4 text-xs">
                    {selected.changelog && (
                      <div>
                        <span className="font-semibold text-foreground">سجل التغييرات: </span>
                        <span className="text-muted-foreground">{selected.changelog}</span>
                      </div>
                    )}
                    {selected.manifest?.highlights && selected.manifest.highlights.length > 0 && (
                      <div>
                        <span className="font-semibold text-foreground">المميزات المذكورة: </span>
                        <span className="text-muted-foreground">
                          {selected.manifest.highlights.join(" · ")}
                        </span>
                      </div>
                    )}
                    {selected.reviewNotes && (
                      <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                        <strong>آخر ملاحظة مراجعة:</strong> {selected.reviewNotes}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  {STAGES.map(([name, desc], index) => {
                    const status = stageStatus(index);
                    const cls =
                      status === "pass"
                        ? "bg-emerald-50 text-emerald-700"
                        : status === "warn"
                          ? "bg-amber-50 text-amber-700"
                          : status === "fail"
                            ? "bg-red-50 text-red-700"
                            : "bg-muted text-muted-foreground";
                    const label =
                      status === "pass"
                        ? "مجتاز"
                        : status === "warn"
                          ? "تحذير"
                          : status === "fail"
                            ? "فشل"
                            : "قيد المراجعة";
                    const interactiveField =
                      index === 3 ? "designUx" : index === 4 ? "preLaunch" : null;
                    return (
                      <div
                        key={name}
                        onClick={() => interactiveField && toggleQaCheck(interactiveField)}
                        className={`rounded-lg border border-border/70 p-3 ${
                          interactiveField ? "cursor-pointer hover:bg-muted/30" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                            {interactiveField && (
                              <CheckCircle2
                                className={`size-3.5 ${
                                  status === "pass" ? "text-emerald-600" : "text-muted-foreground/50"
                                }`}
                              />
                            )}
                            <span>{name}</span>
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] ${cls}`}>
                            {label}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">{desc}</p>
                      </div>
                    );
                  })}
                </div>

                {gate?.errors?.length ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    <div className="mb-1 font-semibold">أخطاء الفحص الآلي:</div>
                    {gate.errors.slice(0, 8).map((error) => (
                      <div key={error}>• {error}</div>
                    ))}
                  </div>
                ) : null}

                {gate?.warnings?.length ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    <div className="mb-1 font-semibold">تحذيرات الأداء والتصميم:</div>
                    {gate.warnings.slice(0, 8).map((warning) => (
                      <div key={warning}>• {warning}</div>
                    ))}
                  </div>
                ) : null}

                {(selected.previewImage ||
                  (selected.manifest?.galleryImages && selected.manifest.galleryImages.length > 0) ||
                  (selected.manifest?.presets && selected.manifest.presets.length > 0)) && (
                  <div className="space-y-3 rounded-lg border border-border/70 bg-muted/20 p-4">
                    <div className="text-xs font-semibold text-foreground">
                      معرض الصور والأنماط (Presets) المرفقة
                    </div>
                    {(selected.previewImage ||
                      (selected.manifest?.galleryImages &&
                        selected.manifest.galleryImages.length > 0)) && (
                      <div className="flex flex-wrap gap-2">
                        {selected.previewImage && (
                          <img
                            src={selected.previewImage}
                            alt="Cover preview"
                            className="h-20 w-32 rounded-md border border-border/70 object-cover object-top"
                          />
                        )}
                        {(selected.manifest?.galleryImages || []).map((imgUrl) => (
                          <img
                            key={imgUrl}
                            src={imgUrl}
                            alt="Gallery screenshot"
                            className="h-20 w-28 rounded-md border border-border/70 object-cover object-top"
                          />
                        ))}
                      </div>
                    )}
                    {selected.manifest?.presets && selected.manifest.presets.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {selected.manifest.presets.map((preset) => (
                          <div
                            key={preset.id}
                            className="flex items-center gap-2 rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex gap-1">
                              {(preset.colors || []).slice(0, 3).map((c, idx) => (
                                <span
                                  key={idx}
                                  className="size-3 rounded-full border border-black/10"
                                  style={{ backgroundColor: `hsl(${c})` }}
                                />
                              ))}
                            </div>
                            <span className="font-medium">{preset.name}</span>
                            <code className="text-[10px] text-muted-foreground" dir="ltr">
                              {preset.id}
                            </code>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {selected.status === "APPROVED" && (
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        السعر الذي سيُفعّل في المتجر عند النشر:{" "}
                        <strong>
                          {selected.manifest?.pricing?.pricingModel === "ONE_TIME" &&
                          Number(selected.manifest.pricing.monthlyPrice) > 0
                            ? `${selected.manifest.pricing.monthlyPrice} ج.م`
                            : "مجاني"}
                        </strong>
                      </span>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={overrideEnabled}
                          onChange={(e) => setOverrideEnabled(e.target.checked)}
                        />
                        <span>تعديل السعر قبل النشر</span>
                      </label>
                    </div>
                    {overrideEnabled && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <select
                          value={overrideModel}
                          onChange={(e) =>
                            setOverrideModel(e.target.value as "FREE" | "ONE_TIME")
                          }
                          className="rounded border border-border/70 bg-background px-2 py-1 text-xs"
                        >
                          <option value="FREE">مجاني</option>
                          <option value="ONE_TIME">مدفوع (EGP)</option>
                        </select>
                        {overrideModel === "ONE_TIME" && (
                          <input
                            dir="ltr"
                            type="number"
                            min={50}
                            max={50000}
                            value={overridePrice}
                            onChange={(e) => setOverridePrice(e.target.value)}
                            className="w-28 rounded border border-border/70 bg-background px-2 py-1 text-xs"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}

                {selected.status !== "PUBLISHED" && (
                  <div>
                    <label className="mb-2 block text-xs font-medium">
                      ملاحظات المراجعة للمطور (إلزامية عند الرفض أو طلب تعديلات)
                    </label>
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="اكتب ملاحظات واضحة تساعد المطور على تحسين القالب أو سبب الرفض..."
                      className="min-h-[84px] w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-4 py-2 text-xs font-medium hover:bg-muted/40 active:scale-[0.97]"
                    disabled={busy}
                    onClick={preview}
                  >
                    <Eye className="size-3.5" />
                    <span>معاينة حية</span>
                  </button>

                  {["IN_REVIEW", "CHANGES_REQUESTED"].includes(selected.status) && (
                    <>
                      <button
                        type="button"
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white active:scale-[0.97]"
                        disabled={busy}
                        onClick={() =>
                          actOnRelease(
                            () => themeMarketplaceService.approveRelease(selected.id),
                            "تم الاعتماد المبدئي للقالب",
                          )
                        }
                      >
                        اعتماد مبدئي (Approve)
                      </button>
                      <button
                        type="button"
                        className="rounded-lg border border-border/70 px-4 py-2 text-xs font-medium active:scale-[0.97]"
                        disabled={busy}
                        onClick={() =>
                          actOnRelease(
                            () => themeMarketplaceService.requestChanges(selected.id, notes),
                            "تم إرسال طلب التعديلات للمطور",
                            { requireNotes: true },
                          )
                        }
                      >
                        طلب تعديلات
                      </button>
                      <button
                        type="button"
                        className="rounded-lg bg-red-50 px-4 py-2 text-xs font-medium text-red-700 active:scale-[0.97]"
                        disabled={busy}
                        onClick={() =>
                          actOnRelease(
                            () => themeMarketplaceService.rejectRelease(selected.id, notes),
                            "تم رفض الإصدار",
                            { requireNotes: true },
                          )
                        }
                      >
                        رفض
                      </button>
                    </>
                  )}

                  {selected.status === "APPROVED" && (
                    <>
                      <button
                        type="button"
                        className="rounded-lg bg-black px-4 py-2 text-xs font-medium text-white active:scale-[0.97]"
                        disabled={busy}
                        onClick={() =>
                          actOnRelease(
                            () =>
                              themeMarketplaceService.publishRelease(
                                selected.id,
                                overrideEnabled
                                  ? {
                                      pricingModel: overrideModel,
                                      monthlyPrice:
                                        overrideModel === "ONE_TIME"
                                          ? Number(overridePrice) || 50
                                          : 0,
                                      currency: "EGP",
                                    }
                                  : null,
                              ),
                            "تم نشر القالب في السوق العام بنجاح",
                          )
                        }
                      >
                        نشر في المتجر العام (Publish)
                      </button>
                      <button
                        type="button"
                        className="rounded-lg border border-border/70 px-4 py-2 text-xs font-medium active:scale-[0.97]"
                        disabled={busy}
                        onClick={() =>
                          actOnRelease(
                            () => themeMarketplaceService.requestChanges(selected.id, notes),
                            "تم طلب تعديلات",
                            { requireNotes: true },
                          )
                        }
                      >
                        طلب تعديلات
                      </button>
                      <button
                        type="button"
                        className="rounded-lg bg-red-50 px-4 py-2 text-xs font-medium text-red-700 active:scale-[0.97]"
                        disabled={busy}
                        onClick={() =>
                          actOnRelease(
                            () => themeMarketplaceService.rejectRelease(selected.id, notes),
                            "تم رفض الإصدار",
                            { requireNotes: true },
                          )
                        }
                      >
                        رفض
                      </button>
                    </>
                  )}

                  {selected.status === "PUBLISHED" && (
                    <button
                      type="button"
                      className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-100 active:scale-[0.97]"
                      disabled={busy}
                      onClick={() => void yankPublished()}
                    >
                      إيقاف النشر وسحب من المتجر (Unpublish)
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {section === "DEVELOPERS" && (
        <div className="rounded-xl border border-border/70 bg-card">
          <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
            <h2 className="text-sm font-semibold">دليل المطورين وشركاء القوالب</h2>
            <span className="text-xs text-muted-foreground">{filteredDevelopers.length} حساب</span>
          </div>
          {filteredDevelopers.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              لا يوجد مطورون مطابقون للبحث.
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {filteredDevelopers.map((developer) => {
                const statusMeta = DEV_STATUS_META[developer.status] ?? {
                  label: developer.status,
                  cls: "bg-muted text-muted-foreground",
                };
                const devReleasesCount = releases.filter(
                  (r) => r.developerId === developer.userId,
                ).length;
                return (
                  <div
                    key={developer.userId}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{developer.displayName}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {devReleasesCount} إصدار مرفوع
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        <span dir="ltr">{developer.slug}</span> ·{" "}
                        {developer.supportEmail || "بدون بريد دعم"}
                      </div>
                      {developer.bio && (
                        <p className="max-w-2xl text-xs text-muted-foreground">{developer.bio}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {developer.status === "ACTIVE" && (
                        <Link
                          to={`/themes/developers/${encodeURIComponent(developer.slug)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-3 py-1.5 text-xs hover:bg-muted/40"
                        >
                          <span>ملف المطور</span>
                          <ExternalLink className="size-3" />
                        </Link>
                      )}
                      <button
                        type="button"
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white active:scale-[0.97] disabled:opacity-50"
                        disabled={busy || developer.status === "ACTIVE"}
                        onClick={() => updateDeveloper(developer.userId, "approve")}
                      >
                        تفعيل
                      </button>
                      <button
                        type="button"
                        className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 active:scale-[0.97] disabled:opacity-50"
                        disabled={busy || developer.status === "SUSPENDED"}
                        onClick={() => updateDeveloper(developer.userId, "reject")}
                      >
                        إيقاف
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {section === "PAYOUTS" && (
        <div className="rounded-xl border border-border/70 bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-5 py-3">
            <h2 className="text-sm font-semibold">طلبات سحب أرباح المطورين</h2>
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">
                {filteredPayoutRequests.length} طلب
              </span>
              {filteredPayoutRequests.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const escapeCell = (val: unknown) => {
                      const raw = String(val ?? "");
                      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
                      return `"${safe.replace(/"/g, '""')}"`;
                    };
                    const header = [
                      "Request ID",
                      "Developer",
                      "Amount",
                      "Currency",
                      "Method",
                      "Account Holder",
                      "Bank",
                      "Account Number",
                      "Status",
                      "Transfer Reference",
                      "Requested At",
                    ];
                    const lines = [
                      header.join(","),
                      ...filteredPayoutRequests.map((r) =>
                        [
                          r.id,
                          r.developerName,
                          r.amount,
                          r.currency,
                          r.method,
                          r.accountHolder,
                          r.bankName,
                          r.accountNumber,
                          r.status,
                          r.transferReference,
                          r.requestedAt,
                        ]
                          .map(escapeCell)
                          .join(","),
                      ),
                    ];
                    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
                      type: "text/csv;charset=utf-8;",
                    });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `maxp-developer-payouts-${new Date().toISOString().slice(0, 10)}.csv`;
                    link.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-3 py-1.5 text-xs hover:bg-muted/40"
                >
                  <Download className="size-3.5" />
                  <span>تصدير CSV للحوالات</span>
                </button>
              )}
            </div>
          </div>
          {filteredPayoutRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              لا توجد طلبات سحب مطابقة حالياً.
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {filteredPayoutRequests.map((item) => {
                const settled = ["PAID", "REJECTED"].includes(item.status);
                const statusMeta = PAYOUT_STATUS_META[item.status] ?? {
                  label: item.status,
                  cls: "bg-muted text-muted-foreground",
                };
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <span>{item.developerName}</span>
                        <span>·</span>
                        <span className="tabular-nums text-emerald-700">
                          {item.amount} {item.currency}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        <span dir="ltr">
                          {item.id} · {item.method} · {item.accountNumber}
                        </span>{" "}
                        · المستفيد: {item.accountHolder}
                        {item.bankName ? ` (${item.bankName})` : ""}
                      </div>
                      {(item.notes || item.transferReference || item.adminNotes) && (
                        <div className="text-[11px] text-muted-foreground">
                          {item.notes ? `ملاحظة المطور: ${item.notes} · ` : ""}
                          {item.transferReference ? (
                            <span className="font-mono text-foreground" dir="ltr">
                              مرجع التحويل: {item.transferReference}
                            </span>
                          ) : null}
                          {item.adminNotes ? ` · ملاحظة الإدارة: ${item.adminNotes}` : ""}
                        </div>
                      )}
                    </div>

                    {!settled && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          dir="ltr"
                          value={transferRefByReq[item.id] ?? ""}
                          onChange={(e) =>
                            setTransferRefByReq((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="رقم مرجع التحويل"
                          className="w-36 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs"
                        />
                        <input
                          value={adminNotesByReq[item.id] ?? ""}
                          onChange={(e) =>
                            setAdminNotesByReq((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="ملاحظة (اختياري)"
                          className="w-36 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs"
                        />
                        {item.status === "PENDING" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePayoutAction(item, "APPROVED")}
                            className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800"
                          >
                            اعتماد
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handlePayoutAction(item, "PAID")}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
                        >
                          تأكيد التحويل
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handlePayoutAction(item, "REJECTED")}
                          className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700"
                        >
                          رفض
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
