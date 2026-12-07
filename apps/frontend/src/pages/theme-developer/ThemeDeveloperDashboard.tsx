import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  Copy,
  ExternalLink,
  LifeBuoy,
  MessageSquare,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeDeveloperReviewItem,
  type ThemeDeveloperThemeMetric,
  type ThemeReleaseRecord,
  type ThemeSupportTicket,
} from "../../services/themeMarketplaceService";
import { buildThemeDemoUrl } from "../marketplace/themeDemoUrl";
import DeveloperPortalLayout from "./DeveloperPortalLayout";
import SandboxStoresPanel from "../../components/developer/SandboxStoresPanel";

const FALLBACK_STATUS = { label: "مسودة", cls: "bg-muted text-muted-foreground" };

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  DRAFT: FALLBACK_STATUS,
  IN_REVIEW: { label: "تحت المراجعة", cls: "bg-amber-50 text-amber-700" },
  CHANGES_REQUESTED: { label: "مطلوب تعديلات", cls: "bg-amber-50 text-amber-700" },
  APPROVED: { label: "مقبول", cls: "bg-emerald-50 text-emerald-700" },
  PUBLISHED: { label: "منشور", cls: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "مرفوض", cls: "bg-red-50 text-red-700" },
  YANKED: { label: "مسحوب", cls: "bg-muted text-muted-foreground" },
};

const FILTER_TABS = [
  { id: "ALL", label: "الكل" },
  { id: "PUBLISHED", label: "منشور" },
  { id: "IN_REVIEW", label: "تحت المراجعة" },
  { id: "DRAFT", label: "مسودة" },
  { id: "REJECTED", label: "مرفوض / تعديلات" },
] as const;

const getReleaseDisplayName = (release: ThemeReleaseRecord): string => {
  const fromTheme =
    typeof release.themeJson?.name === "string" ? release.themeJson.name.trim() : "";
  if (fromTheme) return fromTheme;
  const fromManifest =
    typeof release.manifest?.name === "string" ? release.manifest.name.trim() : "";
  return fromManifest || release.slug;
};

export default function ThemeDeveloperDashboard() {
  const navigate = useNavigate();
  const [releases, setReleases] = useState<ThemeReleaseRecord[]>([]);
  const [themeMetrics, setThemeMetrics] = useState<Map<string, ThemeDeveloperThemeMetric>>(new Map());
  const [reviews, setReviews] = useState<ThemeDeveloperReviewItem[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [supportTickets, setSupportTickets] = useState<ThemeSupportTicket[]>([]);
  const [ticketReplyDrafts, setTicketReplyDrafts] = useState<Record<string, string>>({});
  const [ticketBusyId, setTicketBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activePreview, setActivePreview] = useState<{
    releaseId: string;
    slug: string;
    name: string;
    version: string;
    url: string;
    expiresIn: number;
  } | null>(null);
  const [copiedPreview, setCopiedPreview] = useState(false);

  const loadData = async () => {
    const [releaseList, analytics, reviewList, ticketList] = await Promise.all([
      themeMarketplaceService.listDeveloperReleases(),
      themeMarketplaceService.getDeveloperAnalytics().catch(() => null),
      themeMarketplaceService.listDeveloperReviews().catch(() => []),
      themeMarketplaceService.listDeveloperSupportTickets().catch(() => []),
    ]);
    setReleases(releaseList);
    setReviews(reviewList);
    setSupportTickets(ticketList);
    if (analytics?.themes) {
      setThemeMetrics(new Map(analytics.themes.map((item) => [item.slug, item])));
    }
  };

  useEffect(() => {
    loadData()
      .catch(() => toast.error("تعذر تحميل القوالب"))
      .finally(() => setLoading(false));
  }, []);

  const submit = async (releaseId: string) => {
    setBusyId(releaseId);
    try {
      await themeMarketplaceService.submitForReview(releaseId);
      toast.success("تم الإرسال للمراجعة");
      await loadData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر الإرسال للمراجعة");
    } finally {
      setBusyId(null);
    }
  };

  const withdraw = async (releaseId: string) => {
    setBusyId(releaseId);
    try {
      await themeMarketplaceService.withdrawDeveloperRelease(releaseId);
      toast.success("تم سحب الإصدار إلى المسودات");
      await loadData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر سحب الإصدار");
    } finally {
      setBusyId(null);
    }
  };

  const removeDraft = async (release: ThemeReleaseRecord) => {
    if (!window.confirm(`هل تريد حذف المسودة ${release.slug} v${release.version} نهائياً؟`)) {
      return;
    }
    setBusyId(release.id);
    try {
      await themeMarketplaceService.deleteDeveloperDraft(release.id);
      setActivePreview((current) => (current?.releaseId === release.id ? null : current));
      toast.success("تم حذف المسودة");
      await loadData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر حذف المسودة");
    } finally {
      setBusyId(null);
    }
  };

  const yankRelease = async (release: ThemeReleaseRecord) => {
    if (
      !window.confirm(
        `هل تريد إيقاف نشر الإصدار ${release.slug} v${release.version} وسحبه من المتجر العام؟`,
      )
    ) {
      return;
    }
    setBusyId(release.id);
    try {
      await themeMarketplaceService.yankDeveloperRelease(release.id);
      toast.success("تم إيقاف نشر الإصدار وسحبه من المتجر");
      await loadData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر سحب القالب المنشور");
    } finally {
      setBusyId(null);
    }
  };

  const submitReviewReply = async (item: ThemeDeveloperReviewItem) => {
    const draft = (replyDrafts[item.id] ?? item.reply?.body ?? "").trim();
    if (!draft) {
      toast.error("اكتب نص الرد أولاً");
      return;
    }
    setReplyingId(item.id);
    try {
      const updated = await themeMarketplaceService.replyToThemeReview(item.slug, item.id, draft);
      setReviews((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, reply: updated.reply ?? null } : entry,
        ),
      );
      toast.success("تم نشر الرد الرسمي على التقييم");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر إرسال الرد");
    } finally {
      setReplyingId(null);
    }
  };

  const handleSupportReply = async (
    ticket: ThemeSupportTicket,
    status: "REPLIED" | "CLOSED",
  ) => {
    const replyBody = (ticketReplyDrafts[ticket.id] ?? ticket.replyBody ?? "").trim();
    if (status === "REPLIED" && replyBody.length < 2) {
      toast.error("اكتب نص الرد للتاجر أولاً");
      return;
    }
    setTicketBusyId(ticket.id);
    try {
      const updated = await themeMarketplaceService.replyDeveloperSupportTicket(ticket.id, {
        replyBody: replyBody || undefined,
        status,
      });
      setSupportTickets((current) =>
        current.map((entry) => (entry.id === ticket.id ? updated : entry)),
      );
      toast.success(
        status === "CLOSED" ? "تم إغلاق تذكرة الدعم" : "تم إرسال الرد للتاجر بالبريد الإلكتروني",
      );
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر تحديث التذكرة");
    } finally {
      setTicketBusyId(null);
    }
  };

  const preview = async (release: ThemeReleaseRecord) => {
    setBusyId(release.id);
    try {
      const { token, expiresIn } = await themeMarketplaceService.createDeveloperPreviewToken(
        release.id,
      );
      const url = buildThemeDemoUrl({
        themeId: release.slug,
        releaseId: release.id,
        previewToken: token,
      });
      const name = getReleaseDisplayName(release);
      setActivePreview({
        releaseId: release.id,
        slug: release.slug,
        name,
        version: release.version,
        url,
        expiresIn: expiresIn ?? 1800,
      });
      setCopiedPreview(false);
      const previewWindow = window.open(url, "_blank", "noopener,noreferrer");
      if (previewWindow) {
        toast.success("تم تجهيز رابط المعاينة وفتحه في تبويب جديد");
      } else {
        toast.info("تم تجهيز رابط المعاينة أدناه — افتحه أو انسخ الرابط");
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر فتح معاينة القالب");
    } finally {
      setBusyId(null);
    }
  };

  const copyPreviewLink = async () => {
    if (!activePreview) return;
    try {
      await navigator.clipboard.writeText(activePreview.url);
      setCopiedPreview(true);
      toast.success("تم نسخ رابط المعاينة السري");
      setTimeout(() => setCopiedPreview(false), 2000);
    } catch {
      toast.error("تعذر نسخ الرابط");
    }
  };

  const renderEmptyReleases = () => (
    <div className="px-5 py-12 text-center">
      <div className="text-sm font-medium">
        {releases.length === 0 ? "ابدأ برفع أول قالب لك" : "لا توجد نتائج مطابقة"}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        ارفع ملف القالب JSON أو ZIP وابدأ المراجعة — أو حمّل نموذج البداية من التوثيق.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white"
          onClick={() => navigate("/developer/submit")}
        >
          تقديم قالب
        </button>
        <button
          type="button"
          className="rounded-lg border border-border/70 px-4 py-2 text-xs font-medium"
          onClick={() => navigate("/developer/docs")}
        >
          دليل المواصفات
        </button>
      </div>
    </div>
  );

  const renderReleaseActions = (release: ThemeReleaseRecord, showDeleteLabel = false) => {
    const isPublished = release.status === "PUBLISHED";
    const canDelete = ["DRAFT", "REJECTED", "CHANGES_REQUESTED"].includes(release.status);
    return (
      <>
        <button
          type="button"
          className="rounded-md border border-border/70 px-2.5 py-1 text-[11px] active:scale-[0.97] disabled:opacity-60"
          disabled={busyId === release.id}
          onClick={() => preview(release)}
        >
          {busyId === release.id ? "جارٍ الفتح…" : "معاينة"}
        </button>
        {isPublished && (
          <>
            <button
              type="button"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] text-emerald-700 hover:bg-emerald-100"
              onClick={() =>
                navigate(
                  `/developer/submit?slug=${encodeURIComponent(release.slug)}&baseVersion=${encodeURIComponent(release.version)}`,
                )
              }
            >
              إصدار جديد
            </button>
            <button
              type="button"
              className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] text-red-700 hover:bg-red-100"
              disabled={busyId === release.id}
              onClick={() => yankRelease(release)}
            >
              سحب من المتجر
            </button>
          </>
        )}
        {release.status === "IN_REVIEW" && (
          <button
            type="button"
            className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-800 hover:bg-amber-100"
            disabled={busyId === release.id}
            onClick={() => withdraw(release.id)}
          >
            سحب للمسودة
          </button>
        )}
        {["DRAFT", "CHANGES_REQUESTED"].includes(release.status) && (
          <button
            type="button"
            className="rounded-md bg-petrol px-2.5 py-1 text-[11px] text-white active:scale-[0.97]"
            disabled={busyId === release.id}
            onClick={() => submit(release.id)}
          >
            {busyId === release.id ? "…" : "إرسال للمراجعة"}
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            title="حذف المسودة"
            aria-label="حذف المسودة"
            className={`inline-flex items-center gap-1 rounded-md text-muted-foreground hover:bg-red-50 hover:text-red-600 ${
              showDeleteLabel ? "border border-red-200/80 px-2.5 py-1 text-[11px] text-red-600" : "p-1.5"
            }`}
            disabled={busyId === release.id}
            onClick={() => removeDraft(release)}
          >
            <Trash2 className="size-3.5" />
            {showDeleteLabel && <span>حذف المسودة</span>}
          </button>
        )}
      </>
    );
  };

  const filteredReleases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return releases.filter((release) => {
      if (statusFilter === "PUBLISHED" && release.status !== "PUBLISHED") return false;
      if (
        statusFilter === "IN_REVIEW" &&
        !["IN_REVIEW", "APPROVED"].includes(release.status)
      ) {
        return false;
      }
      if (statusFilter === "DRAFT" && release.status !== "DRAFT") return false;
      if (
        statusFilter === "REJECTED" &&
        !["REJECTED", "CHANGES_REQUESTED"].includes(release.status)
      ) {
        return false;
      }
      if (!q) return true;
      return `${release.slug} ${getReleaseDisplayName(release)} ${release.version}`
        .toLowerCase()
        .includes(q);
    });
  }, [releases, statusFilter, searchQuery]);

  const published = releases.filter((r) => r.status === "PUBLISHED").length;
  const inReview = releases.filter((r) =>
    ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"].includes(r.status),
  ).length;
  const rejected = releases.filter((r) => r.status === "REJECTED").length;
  const totalInstalls = Array.from(themeMetrics.values()).reduce(
    (sum, item) => sum + item.installations,
    0,
  );

  return (
    <DeveloperPortalLayout>
      <div className="space-y-5">
        <div className="rounded-xl border border-border/70 bg-card p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-foreground">
                قوالبي في MaxP Theme Store
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                قدّم قوالبك، عاينها قبل النشر، أدر الإصدارات، وتابع التثبيتات وملاحظات الإدارة.
              </p>
            </div>
            <button
              type="button"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
              onClick={() => navigate("/developer/submit")}
            >
              تقديم قالب جديد
            </button>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["منشور", published],
              ["تحت المراجعة", inReview],
              ["مرفوض", rejected],
              ["إجمالي التثبيتات", totalInstalls],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-border/70 bg-background p-4">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
              </div>
            ))}
          </div>
        </div>

        {activePreview && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-950">
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold">
                رابط المعاينة جاهز لقالب: {activePreview.name}
              </div>
              <div className="truncate font-mono text-[11px] text-emerald-800" dir="ltr">
                {activePreview.url}
              </div>
              <div className="text-[11px] text-emerald-700">
                صالح لمدة {Math.max(1, Math.round(activePreview.expiresIn / 60))} دقيقة على متجر الديمو.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={activePreview.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
              >
                <ExternalLink className="size-3.5" />
                <span>فتح المعاينة</span>
              </a>
              <button
                type="button"
                onClick={copyPreviewLink}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-medium text-emerald-900 hover:bg-emerald-100"
              >
                {copiedPreview ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                <span>{copiedPreview ? "تم النسخ" : "نسخ الرابط"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActivePreview(null)}
                aria-label="إغلاق شريط المعاينة"
                className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        )}

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="flex flex-col gap-3 border-b border-border/70 px-5 py-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${
                    statusFilter === tab.id
                      ? "bg-petrol font-medium text-white"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث بالمعرّف أو الإصدار..."
                  className="h-8 rounded-lg border border-border/70 bg-background ps-8 pe-3 text-xs outline-none"
                />
              </div>
              <button
                type="button"
                className="shrink-0 text-xs font-medium text-emerald-700 hover:underline"
                onClick={() => navigate("/developer/submit")}
              >
                + رفع إصدار
              </button>
            </div>
          </div>

          <div className="divide-y divide-border/70 md:hidden">
            {loading ? (
              <div className="px-5 py-10 text-center text-sm text-muted-foreground">جارٍ التحميل…</div>
            ) : filteredReleases.length === 0 ? (
              renderEmptyReleases()
            ) : (
              filteredReleases.map((release) => {
                const meta = STATUS_LABELS[release.status] ?? FALLBACK_STATUS;
                const displayName = getReleaseDisplayName(release);
                const presetsCount = Array.isArray(release.manifest?.presets)
                  ? release.manifest?.presets.length ?? 0
                  : 0;
                const showNotes =
                  Boolean(release.reviewNotes) &&
                  ["REJECTED", "CHANGES_REQUESTED"].includes(release.status);
                return (
                  <div key={release.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-sm text-foreground">{displayName}</div>
                        {displayName !== release.slug && (
                          <div dir="ltr" className="text-[11px] font-mono text-muted-foreground text-right">
                            {release.slug}
                          </div>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          <span dir="ltr" className="tabular-nums">v{release.version}</span>
                          <span>·</span>
                          <span>الدرجة: {release.gateReport?.score ?? "—"}</span>
                          {presetsCount > 0 && <span>· {presetsCount} أنماط مرفقة</span>}
                        </div>
                      </div>
                      <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </div>
                    {showNotes && (
                      <div
                        className={`text-[11px] ${
                          release.status === "REJECTED" ? "text-red-600" : "text-amber-700"
                        }`}
                      >
                        ملاحظة المراجع: {release.reviewNotes}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderReleaseActions(release, true)}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/70 text-right text-[11px] text-muted-foreground">
                  <th className="px-5 py-3 font-medium">القالب</th>
                  <th className="px-5 py-3 font-medium">الإصدار</th>
                  <th className="px-5 py-3 font-medium">الحالة</th>
                  <th className="px-5 py-3 font-medium">الدرجة</th>
                  <th className="px-5 py-3 font-medium">التثبيتات</th>
                  <th className="px-5 py-3 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                      جارٍ التحميل…
                    </td>
                  </tr>
                ) : filteredReleases.length === 0 ? (
                  <tr>
                    <td colSpan={6}>{renderEmptyReleases()}</td>
                  </tr>
                ) : (
                  filteredReleases.map((release) => {
                    const meta = STATUS_LABELS[release.status] ?? FALLBACK_STATUS;
                    const metric = themeMetrics.get(release.slug);
                    const displayName = getReleaseDisplayName(release);
                    const presetsCount = Array.isArray(release.manifest?.presets)
                      ? release.manifest?.presets.length ?? 0
                      : 0;
                    const showNotes =
                      Boolean(release.reviewNotes) &&
                      ["REJECTED", "CHANGES_REQUESTED"].includes(release.status);
                    const isPublished = release.status === "PUBLISHED";
                    return (
                      <tr key={release.id} className="border-b border-border/70 last:border-0">
                        <td className="px-5 py-3 font-medium">
                          <div className="flex items-center gap-3">
                            {release.previewImage && (
                              <img
                                src={release.previewImage}
                                alt={displayName}
                                className="h-10 w-14 shrink-0 rounded border border-border/70 object-cover object-top"
                              />
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span>{displayName}</span>
                                {release.manifest?.pricing?.pricingModel === "ONE_TIME" &&
                                release.manifest.pricing.monthlyPrice > 0 ? (
                                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                    {release.manifest.pricing.monthlyPrice} ج.م
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-normal text-muted-foreground">
                                    مجاني
                                  </span>
                                )}
                              </div>
                              {displayName !== release.slug && (
                                <div dir="ltr" className="text-[11px] font-mono font-normal text-muted-foreground text-right">
                                  {release.slug}
                                </div>
                              )}
                              {presetsCount > 0 && (
                                <div className="text-[11px] font-normal text-muted-foreground">
                                  {presetsCount} أنماط مرفقة
                                </div>
                              )}
                              {showNotes && (
                                <div
                                  className={`mt-1 text-[11px] font-normal ${
                                    release.status === "REJECTED" ? "text-red-600" : "text-amber-700"
                                  }`}
                                >
                                  ملاحظة المراجع: {release.reviewNotes}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 tabular-nums" dir="ltr">v{release.version}</td>
                        <td className="px-5 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-5 py-3 tabular-nums">{release.gateReport?.score ?? "—"}</td>
                        <td className="px-5 py-3 text-xs tabular-nums">
                          {isPublished && metric
                            ? `${metric.installations} (${metric.activeInstallations} نشط)`
                            : "—"}
                        </td>
                        <td className="px-5 py-3 text-end whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {renderReleaseActions(release, false)}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="size-4 text-petrol" />
              <h2 className="text-sm font-semibold">تقييمات التجار والرد الرسمي</h2>
            </div>
            <span className="text-xs text-muted-foreground">{reviews.length} تقييم</span>
          </div>

          {reviews.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              لا توجد تقييمات على قوالبك حتى الآن. عند تقييم أي تاجر لقوالبك يمكنك الرد عليه علناً من هنا.
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {reviews.map((rev) => {
                const draftValue = replyDrafts[rev.id] ?? rev.reply?.body ?? "";
                return (
                  <div key={rev.id} className="space-y-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium" dir="ltr">
                          {rev.slug}
                        </span>
                        <span className="text-xs font-semibold">
                          {rev.companyName || "تاجر"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600">
                          <Star className="size-3.5 fill-amber-400 text-amber-400" />
                          {rev.rating}
                        </span>
                      </div>
                      {rev.createdAt && (
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {new Date(rev.createdAt).toLocaleDateString("ar-EG")}
                        </span>
                      )}
                    </div>
                    {(rev.title || rev.body) && (
                      <div className="text-xs leading-6 text-foreground">
                        {rev.title && <div className="font-semibold">{rev.title}</div>}
                        {rev.body && <p className="text-muted-foreground">{rev.body}</p>}
                      </div>
                    )}
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        value={draftValue}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                        }
                        placeholder="اكتب ردك الرسمي للتاجر..."
                        className="flex-1 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={replyingId === rev.id}
                        onClick={() => submitReviewReply(rev)}
                        className="shrink-0 rounded-lg bg-petrol px-4 py-2 text-xs font-medium text-white active:scale-[0.98] disabled:opacity-60"
                      >
                        {replyingId === rev.id
                          ? "جارٍ الحفظ…"
                          : rev.reply
                            ? "تحديث الرد"
                            : "نشر الرد"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
            <div className="flex items-center gap-2">
              <LifeBuoy className="size-4 text-emerald-600" />
              <h2 className="text-sm font-semibold">تذاكر دعم التجار المباشرة</h2>
            </div>
            <span className="text-xs text-muted-foreground">{supportTickets.length} تذكرة</span>
          </div>

          {supportTickets.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              لا توجد رسائل دعم من التجار حالياً.
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {supportTickets.map((ticket) => (
                <div key={ticket.id} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded bg-muted px-2 py-0.5 font-medium" dir="ltr">
                        {ticket.slug}
                      </span>
                      <span className="font-semibold">{ticket.requesterName}</span>
                      <span className="text-muted-foreground" dir="ltr">
                        ({ticket.requesterEmail})
                      </span>
                      {ticket.storeName && (
                        <span className="text-muted-foreground">· {ticket.storeName}</span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] ${
                          ticket.status === "CLOSED"
                            ? "bg-muted text-muted-foreground"
                            : ticket.status === "REPLIED"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {ticket.status === "CLOSED"
                          ? "مغلقة"
                          : ticket.status === "REPLIED"
                            ? "تم الرد"
                            : "مفتوحة"}
                      </span>
                    </div>
                    {ticket.createdAt && (
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {new Date(ticket.createdAt).toLocaleDateString("ar-EG")}
                      </span>
                    )}
                  </div>
                  <div className="text-xs">
                    <div className="font-semibold text-foreground">{ticket.subject}</div>
                    <p className="mt-1 leading-6 text-muted-foreground">{ticket.message}</p>
                  </div>
                  {ticket.status !== "CLOSED" && (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        value={ticketReplyDrafts[ticket.id] ?? ticket.replyBody ?? ""}
                        onChange={(e) =>
                          setTicketReplyDrafts((prev) => ({
                            ...prev,
                            [ticket.id]: e.target.value,
                          }))
                        }
                        placeholder="اكتب ردك لإرساله لبريد التاجر..."
                        className="flex-1 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={ticketBusyId === ticket.id}
                        onClick={() => void handleSupportReply(ticket, "REPLIED")}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
                      >
                        إرسال الرد
                      </button>
                      <button
                        type="button"
                        disabled={ticketBusyId === ticket.id}
                        onClick={() => void handleSupportReply(ticket, "CLOSED")}
                        className="rounded-lg border border-border/70 px-3 py-2 text-xs hover:bg-muted/40"
                      >
                        إغلاق
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <SandboxStoresPanel apiBase="/theme-developer" lang="ar" />
      </div>
    </DeveloperPortalLayout>
  );
}
