import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../../services/apiClient";
import { useAuth } from "../../hooks/useAuthSimple";
import { useCurrency } from "../../hooks/useCurrency";
import { toast } from "sonner";
import { tToast } from "../../utils/i18n-toast";
import { useTheme } from "../../hooks/useTheme";
import { createStorageKey, getWithExpiry, setWithExpiry } from "../../utils/storage";
import {
  buildAffiliateCatalogUrl,
  buildAffiliateProductUrl,
  type AffiliateStoreCompany,
} from "./affiliateStoreLinks";
import { copyAffiliateText } from "./affiliateClipboard";
import {
  ChartBarIcon,
  CurrencyDollarIcon,
  ShoppingBagIcon,
  UserGroupIcon,
  LinkIcon,
  ClipboardDocumentListIcon,
  ArrowTrendingUpIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";

interface AffiliateStats {
  totalEarnings: number;
  paidEarnings: number;
  pendingEarnings: number;
  totalSales: number;
  totalClicks: number;
  conversionRate: number;
  totalOrders: number;
  totalCommissions: number;
}

interface AffiliateCommission {
  id: string;
  amount: number;
  status: string;
  createdAt: string;
  order?: {
    orderNumber?: string | null;
  } | null;
}

interface Affiliate {
  id: string;
  affiliateCode: string;
  commissionType: "PERCENTAGE" | "MARKUP";
  commissionRate: number;
  status: string;
  canCreateOrdersForOthers?: boolean;
  canViewCustomerData?: boolean;
  statusReason?: string | null;
  reviewedAt?: string | null;
  identityDocumentStatus?: string | null;
  identityDocumentReviewNote?: string | null;
  identityDocumentReviewedAt?: string | null;
  totalEarnings: number;
  paidEarnings: number;
  pendingEarnings: number;
  totalSales: number;
  totalClicks: number;
  conversionRate: number;
  company?: AffiliateStoreCompany | null;
}

const getApiErrorMessage = (error: unknown, fallback: string) => {
  if (
    error &&
    typeof error === "object" &&
    "response" in error &&
    error.response &&
    typeof error.response === "object" &&
    "data" in error.response &&
    error.response.data &&
    typeof error.response.data === "object" &&
    "message" in error.response.data &&
    typeof error.response.data.message === "string"
  ) {
    return error.response.data.message;
  }

  return fallback;
};

const AffiliateDashboard: React.FC = () => {
  const { user } = useAuth();
  const { formatPrice } = useCurrency();
  const { actualTheme } = useTheme();
  const isDark = actualTheme === "dark";
  const [affiliate, setAffiliate] = useState<Affiliate | null>(null);
  const [stats, setStats] = useState<AffiliateStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recentCommissions, setRecentCommissions] = useState<
    AffiliateCommission[]
  >([]);
  const [replacementDocument, setReplacementDocument] = useState<File | null>(
    null,
  );
  const [uploadingReplacementDocument, setUploadingReplacementDocument] =
    useState(false);
  const CACHE_TTL_MS = 60_000;

  const cacheKey = useMemo(() => {
    const companyId = user?.companyId || user?.company?.id || "unknown";
    return createStorageKey("affiliate-dashboard", companyId);
  }, [user?.company?.id, user?.companyId]);

  const applyCachedPayload = useCallback((payload: {
    affiliate: Affiliate | null;
    stats: AffiliateStats | null;
    recentCommissions: AffiliateCommission[];
  }) => {
    setAffiliate(payload.affiliate);
    setStats(payload.stats);
    setRecentCommissions(payload.recentCommissions || []);
  }, []);

  const loadAffiliateData = useCallback(async ({ signal, background = false } = {}) => {
    try {
      if (!background) {
        setLoading(true);
        setError(null);
      }

      const [affiliateRes, statsRes, commissionsRes] = await Promise.all([
        apiClient.get("/affiliates/me", { signal }),
        apiClient.get("/affiliates/stats", { signal }),
        apiClient.get("/affiliates/commissions?limit=5", { signal }),
      ]);

      if (affiliateRes.data.success) {
        setAffiliate(affiliateRes.data.data);
      }

      if (statsRes.data.success) {
        setStats(statsRes.data.data);
      }

      if (commissionsRes.data.success) {
        setRecentCommissions(commissionsRes.data.data);
      }

      setWithExpiry(
        cacheKey,
        {
          affiliate: affiliateRes.data.success ? affiliateRes.data.data : null,
          stats: statsRes.data.success ? statsRes.data.data : null,
          recentCommissions: commissionsRes.data.success ? commissionsRes.data.data : [],
        },
        CACHE_TTL_MS,
      );
    } catch (error: unknown) {
      console.error("Error loading affiliate data:", error);
      if (!background) {
        setError(getApiErrorMessage(error, "فشل تحميل البيانات"));
      }
    } finally {
      if (!background) {
        setLoading(false);
      }
    }
  }, [cacheKey]);

  useEffect(() => {
    const controller = new AbortController();
    setAffiliate(null);
    setStats(null);
    setRecentCommissions([]);
    setError(null);
    const cached = getWithExpiry<{
      affiliate: Affiliate | null;
      stats: AffiliateStats | null;
      recentCommissions: AffiliateCommission[];
    }>(cacheKey);

    if (cached) {
      applyCachedPayload(cached);
      setLoading(false);
      loadAffiliateData({ signal: controller.signal, background: true });
    } else {
      loadAffiliateData({ signal: controller.signal });
    }

    return () => controller.abort();
  }, [cacheKey, loadAffiliateData, applyCachedPayload]);

  const generateAffiliateLink = (productId?: string) => {
    if (!affiliate) return "";
    if (productId) {
      return buildAffiliateProductUrl(affiliate, productId);
    }
    return buildAffiliateCatalogUrl(affiliate);
  };

  const copyToClipboard = async (text: string) => {
    const copied = await copyAffiliateText(text);
    if (copied) {
      tToast.success("AffiliateDashboard.msg_8552");
      return;
    }
    tToast.error("AffiliateDashboard.msg_6c14");
  };

  const uploadReplacementDocument = async () => {
    if (!affiliate || !replacementDocument) {
      tToast.error("AffiliateDashboard.msg_ea5b");
      return;
    }

    try {
      setUploadingReplacementDocument(true);
      const formData = new FormData();
      formData.append("identityDocument", replacementDocument);

      const response = await apiClient.post<
        { success: boolean; data?: Affiliate; message?: string },
        FormData
      >("/affiliates/me/identity-document", formData);

      if (response.data.success && response.data.data) {
        setAffiliate(response.data.data);
        setReplacementDocument(null);
        tToast.success("AffiliateDashboard.msg_e5e2");
      }
    } catch (error: unknown) {
      toast.error(
        getApiErrorMessage(error, "فشل رفع النسخة الجديدة من مستند الاعتماد"),
      );
    } finally {
      setUploadingReplacementDocument(false);
    }
  };

  const canCreateOrdersForOthers = affiliate?.canCreateOrdersForOthers !== false;
  const canViewCustomerData = affiliate?.canViewCustomerData !== false;
  const quickActionCount =
    2 + (canCreateOrdersForOthers ? 1 : 0) + (canViewCustomerData ? 1 : 0);
  const quickActionGridClass =
    quickActionCount >= 4
      ? "md:grid-cols-4"
      : quickActionCount === 3
        ? "md:grid-cols-3"
        : "md:grid-cols-2";

  if (loading && !affiliate) {
    return (
      <div
        className={`flex items-center justify-center min-h-screen ${isDark ? "bg-foreground" : "bg-muted/30"}`}
      >
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error && !affiliate) {
    return (
      <div
        className={`min-h-screen ${isDark ? "bg-foreground" : "bg-muted/30"} px-3 pb-24 pt-4 text-center text-muted-foreground sm:p-6`}
      >
        {error}
      </div>
    );
  }

  if (!affiliate) {
    return (
      <div
        className={`min-h-screen ${isDark ? "bg-foreground" : "bg-muted/30"} px-3 pb-24 pt-4 sm:p-6`}
      >
        <div
          className={`w-full ${isDark ? "bg-warning/15 border-warning" : "bg-warning/10 border-warning"} rounded-xl border p-5 text-center shadow-sm sm:p-6`}
        >
          <h2
            className={`text-xl font-semibold ${isDark ? "text-warning" : "text-warning"} mb-2`}
          >
            لم يتم تسجيلك كمسوق بعد
          </h2>
          <p
            className={isDark ? "text-warning mb-4" : "text-warning mb-4"}
          >
            سجل الآن للبدء في كسب العمولات
          </p>
          <Link
            to="/affiliates/register"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-white transition hover:bg-primary"
          >
            تسجيل كمسوق
          </Link>
        </div>
      </div>
    );
  }

  if (affiliate.status !== "ACTIVE") {
    const isSuspended = affiliate.status === "SUSPENDED";
    const title = isSuspended ? "حسابك موقوف حالياً" : "حسابك قيد المراجعة";
    const description =
      affiliate.statusReason ||
      (isSuspended
        ? "تم إيقاف حسابك حالياً. راجع الإدارة لمعرفة السبب وخطوات إعادة التفعيل."
        : "سيتم تفعيل حسابك قريباً بعد مراجعة طلبك");
    const documentStatusDescription =
      affiliate.identityDocumentStatus === "REJECTED"
        ? affiliate.identityDocumentReviewNote ||
          "مستند الاعتماد مرفوض حالياً. راجع الإدارة ثم أعد رفع مستند واضح وصحيح."
        : affiliate.identityDocumentStatus === "PENDING_REVIEW"
          ? "مستند الاعتماد قيد المراجعة حالياً من الإدارة."
          : null;

    return (
      <div
        className={`min-h-screen ${isDark ? "bg-foreground" : "bg-muted/30"} px-3 pb-24 pt-4 sm:p-6`}
      >
        <div
          className={`w-full ${
            isSuspended
              ? isDark
                ? "bg-destructive/15 border-destructive"
                : "bg-destructive/10 border-destructive"
              : isDark
                ? "bg-warning/15 border-warning"
                : "bg-warning/10 border-warning"
          } rounded-xl border p-5 text-center shadow-sm sm:p-6`}
        >
          <h2
            className={`text-xl font-semibold ${
              isSuspended
                ? isDark
                  ? "text-destructive"
                  : "text-destructive"
                : isDark
                  ? "text-warning"
                  : "text-warning"
            } mb-2`}
          >
            {title}
          </h2>
          <p
            className={
              isSuspended
                ? isDark
                  ? "text-destructive"
                  : "text-destructive"
                : isDark
                  ? "text-warning"
                  : "text-warning"
            }
          >
            {description}
          </p>
          {documentStatusDescription && (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
                affiliate.identityDocumentStatus === "REJECTED"
                  ? isDark
                    ? "border-destructive bg-destructive/15 text-destructive"
                    : "border-destructive/20 bg-destructive/10 text-destructive"
                  : isDark
                    ? "border-warning bg-warning/15 text-warning"
                    : "border-warning/20 bg-warning/10 text-warning"
              }`}
            >
              {documentStatusDescription}
            </div>
          )}
          {affiliate.identityDocumentStatus === "REJECTED" && (
            <div
              className={`mx-auto mt-5 max-w-xl rounded-xl border p-4 text-right ${
                isDark
                  ? "border-border bg-muted"
                  : "border-border/70 bg-card"
              }`}
            >
              <h3
                className={`text-sm font-semibold ${
                  isDark ? "text-white" : "text-foreground"
                }`}
              >
                رفع نسخة جديدة من مستند الاعتماد
              </h3>
              <p
                className={`mt-2 text-sm ${
                  isDark ? "text-muted-foreground" : "text-muted-foreground"
                }`}
              >
                ارفع ملفًا أوضح أو أحدث ليعود طلبك إلى المراجعة بدل البقاء في
                حالة الرفض.
              </p>
              <input
                type="file"
                accept="image/*,.pdf,application/pdf"
                aria-label="رفع نسخة جديدة من مستند الاعتماد"
                onChange={(e) =>
                  setReplacementDocument(e.target.files?.[0] || null)
                }
                className={`mt-4 min-h-11 w-full rounded-xl border px-4 py-2 ${
                  isDark
                    ? "border-border bg-muted text-foreground file:bg-foreground file:text-background"
                    : "border-border bg-card text-foreground"
                }`}
              />
              {replacementDocument && (
                <p className="mt-2 text-xs text-success dark:text-success">
                  الملف المختار: {replacementDocument.name}
                </p>
              )}
              <button
                type="button"
                onClick={uploadReplacementDocument}
                disabled={!replacementDocument || uploadingReplacementDocument}
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
              >
                {uploadingReplacementDocument
                  ? "جارٍ رفع النسخة..."
                  : "رفع نسخة جديدة"}
              </button>
            </div>
          )}
          {affiliate.reviewedAt && (
            <p className="mt-3 text-xs text-muted-foreground">
              آخر مراجعة:{" "}
              {new Date(affiliate.reviewedAt).toLocaleDateString("ar-EG")}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${isDark ? "bg-foreground" : "bg-muted/30"} px-3 pb-24 pt-4 sm:p-6`}
    >
      <div className="w-full space-y-4 sm:space-y-6">
        <div>
          <h1
            className={`text-2xl font-bold sm:text-3xl ${isDark ? "text-white" : "text-foreground"}`}
          >
            لوحة تحكم المسوق
          </h1>
          <p className={`${isDark ? "text-muted-foreground" : "text-muted-foreground"} mt-1 text-sm sm:mt-2 sm:text-base`}>
            كود الإحالة الخاص بك:{" "}
            <strong className={isDark ? "text-white" : "text-foreground"}>
              {affiliate.affiliateCode}
            </strong>
          </p>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-2 md:gap-6 lg:grid-cols-4">
          <div
            className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} rounded-xl border p-4 shadow-sm sm:p-6`}
          >
            <div className="flex items-center justify-between">
              <div>
                <p
                  className={`text-xs sm:text-sm ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
                >
                  إجمالي الأرباح
                </p>
                <p
                  className={`mt-2 text-2xl font-bold sm:text-3xl ${isDark ? "text-white" : "text-foreground"}`}
                >
                  {formatPrice(affiliate.totalEarnings)}
                </p>
              </div>
              <CurrencyDollarIcon className="hidden h-8 w-8 text-success sm:block" />
            </div>
          </div>

          <div
            className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} rounded-xl border p-4 shadow-sm sm:p-6`}
          >
            <div className="flex items-center justify-between">
              <div>
                <p
                  className={`text-xs sm:text-sm ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
                >
                  الأرباح المعلقة
                </p>
                <p
                  className={`mt-2 text-2xl font-bold sm:text-3xl ${isDark ? "text-white" : "text-foreground"}`}
                >
                  {formatPrice(affiliate.pendingEarnings)}
                </p>
              </div>
              <ChartBarIcon className="hidden h-8 w-8 text-primary sm:block" />
            </div>
          </div>

          <div
            className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} rounded-xl border p-4 shadow-sm sm:p-6`}
          >
            <div className="flex items-center justify-between">
              <div>
                <p
                  className={`text-xs sm:text-sm ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
                >
                  إجمالي المبيعات
                </p>
                <p
                  className={`mt-2 text-2xl font-bold sm:text-3xl ${isDark ? "text-white" : "text-foreground"}`}
                >
                  {affiliate.totalSales}
                </p>
              </div>
              <ShoppingBagIcon className="hidden h-8 w-8 text-primary sm:block" />
            </div>
          </div>

          <div
            className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} rounded-xl border p-4 shadow-sm sm:p-6`}
          >
            <div className="flex items-center justify-between">
              <div>
                <p
                  className={`text-xs sm:text-sm ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
                >
                  معدل التحويل
                </p>
                <p
                  className={`mt-2 text-2xl font-bold sm:text-3xl ${isDark ? "text-white" : "text-foreground"}`}
                >
                  {affiliate.conversionRate.toFixed(2)}%
                </p>
              </div>
              <ArrowTrendingUpIcon className="hidden h-8 w-8 text-warning sm:block" />
            </div>
          </div>
        </div>

        {/* Affiliate Link Generator */}
        <div
          className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} rounded-xl border p-4 shadow-sm sm:p-6`}
        >
          <h2
            className={`mb-4 flex items-center gap-2 text-lg font-semibold sm:text-xl ${isDark ? "text-white" : "text-foreground"}`}
          >
            <LinkIcon className="h-6 w-6" />
            رابط الإحالة الخاص بك
          </h2>
          <div className="space-y-4">
            <div>
              <label
                className={`block text-sm font-medium ${isDark ? "text-muted-foreground" : "text-foreground"} mb-2`}
              >
                رابط عام (للمتجر)
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  readOnly
                  value={generateAffiliateLink()}
                  className={`min-h-11 flex-1 rounded-xl border px-4 py-2 text-sm ${
                    isDark
                      ? "bg-foreground border-border text-white"
                      : "bg-card border-border text-foreground"
                  }`}
                />
                <button
                  onClick={() => copyToClipboard(generateAffiliateLink())}
                  className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary"
                >
                  نسخ
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div
          className={`grid grid-cols-2 ${quickActionGridClass} gap-3 sm:gap-6`}
        >
          <Link
            to="/affiliates/orders"
            className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} min-h-28 rounded-xl border p-4 shadow-sm transition hover:shadow-md sm:p-6`}
          >
            <div className="flex h-full items-center gap-3 sm:gap-4">
              <ClipboardDocumentListIcon className="h-7 w-7 shrink-0 text-primary sm:h-8 sm:w-8" />
              <div>
                <h3
                  className={`font-semibold ${isDark ? "text-white" : "text-foreground"}`}
                >
                  طلباتي
                </h3>
                <p
                  className={`mt-1 text-xs sm:text-sm ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
                >
                  عرض جميع الطلبات
                </p>
              </div>
            </div>
          </Link>

          {canCreateOrdersForOthers && (
            <Link
              to="/affiliates/orders/create"
              className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} min-h-28 rounded-xl border p-4 shadow-sm transition hover:shadow-md sm:p-6`}
            >
              <div className="flex h-full items-center gap-3 sm:gap-4">
                <PencilSquareIcon className="h-7 w-7 shrink-0 text-success sm:h-8 sm:w-8" />
                <div>
                  <h3
                    className={`font-semibold ${isDark ? "text-white" : "text-foreground"}`}
                  >
                    طلب جديد للعميل
                  </h3>
                  <p
                    className={`mt-1 text-xs sm:text-sm ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
                  >
                    تجهيز الطلب من منتجات الشركة
                  </p>
                </div>
              </div>
            </Link>
          )}

          <Link
            to="/affiliates/referrals"
            className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} min-h-28 rounded-xl border p-4 shadow-sm transition hover:shadow-md sm:p-6`}
          >
            <div className="flex h-full items-center gap-3 sm:gap-4">
              <LinkIcon className="h-7 w-7 shrink-0 text-warning sm:h-8 sm:w-8" />
              <div>
                <h3
                  className={`font-semibold ${isDark ? "text-white" : "text-foreground"}`}
                >
                  إحالاتي
                </h3>
                <p
                  className={`mt-1 text-xs sm:text-sm ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
                >
                  {canViewCustomerData
                    ? "متابعة التحويلات والعملاء"
                    : "متابعة التحويلات"}
                </p>
              </div>
            </div>
          </Link>

          {canViewCustomerData && (
            <Link
              to="/affiliates/customers"
              className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} min-h-28 rounded-xl border p-4 shadow-sm transition hover:shadow-md sm:p-6`}
            >
              <div className="flex h-full items-center gap-3 sm:gap-4">
                <UserGroupIcon className="h-7 w-7 shrink-0 text-primary sm:h-8 sm:w-8" />
                <div>
                  <h3
                    className={`font-semibold ${isDark ? "text-white" : "text-foreground"}`}
                  >
                    عملائي
                  </h3>
                  <p
                    className={`mt-1 text-xs sm:text-sm ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
                  >
                    عرض العملاء المرتبطين
                  </p>
                </div>
              </div>
            </Link>
          )}
        </div>

        {/* Recent Commissions */}
        <div
          className={`${isDark ? "border-border bg-muted" : "border-border/50 bg-card"} overflow-hidden rounded-xl border shadow-sm`}
        >
          <h2
            className={`p-4 text-lg font-semibold sm:text-xl ${isDark ? "text-white" : "text-foreground"}`}
          >
            آخر العمولات
          </h2>
          {recentCommissions.length > 0 ? (
            <div className="p-3 md:p-0">
              <table className="block min-w-full md:table md:divide-y md:divide-border">
                <thead className={`hidden md:table-header-group ${isDark ? "bg-foreground" : "bg-muted/30"}`}>
                  <tr>
                    <th
                      className={`px-6 py-3 text-right text-xs font-medium uppercase ${
                        isDark ? "text-muted-foreground" : "text-muted-foreground"
                      }`}
                    >
                      رقم الطلب
                    </th>
                    <th
                      className={`px-6 py-3 text-right text-xs font-medium uppercase ${
                        isDark ? "text-muted-foreground" : "text-muted-foreground"
                      }`}
                    >
                      المبلغ
                    </th>
                    <th
                      className={`px-6 py-3 text-right text-xs font-medium uppercase ${
                        isDark ? "text-muted-foreground" : "text-muted-foreground"
                      }`}
                    >
                      الحالة
                    </th>
                    <th
                      className={`px-6 py-3 text-right text-xs font-medium uppercase ${
                        isDark ? "text-muted-foreground" : "text-muted-foreground"
                      }`}
                    >
                      التاريخ
                    </th>
                  </tr>
                </thead>
                <tbody
                  className={`block space-y-3 md:table-row-group md:space-y-0 ${isDark ? "md:bg-foreground md:divide-border" : "md:bg-card md:divide-border"} md:divide-y`}
                >
                  {recentCommissions.map((commission) => (
                    <tr
                      key={commission.id}
                      className={`block rounded-xl border p-4 transition md:table-row md:rounded-none md:border-0 md:p-0 ${
                        isDark
                          ? "border-border bg-muted hover:bg-muted"
                          : "border-border/50 bg-card hover:bg-muted"
                      }`}
                    >
                      <td
                        className={`flex items-center justify-between gap-4 pb-3 text-sm md:table-cell md:px-6 md:py-4 md:whitespace-nowrap ${isDark ? "text-muted-foreground" : "text-foreground"}`}
                      >
                        <span className="text-xs font-medium text-muted-foreground md:hidden">
                          رقم الطلب
                        </span>
                        <span>{commission.order?.orderNumber || "-"}</span>
                      </td>
                      <td className="flex items-center justify-between gap-4 border-t py-3 text-sm font-medium text-success md:table-cell md:border-0 md:px-6 md:py-4 md:whitespace-nowrap">
                        <span className="text-xs font-medium text-muted-foreground md:hidden">
                          المبلغ
                        </span>
                        <span>{formatPrice(commission.amount)}</span>
                      </td>
                      <td className="flex items-center justify-between gap-4 border-t py-3 md:table-cell md:border-0 md:px-6 md:py-4 md:whitespace-nowrap">
                        <span className="text-xs font-medium text-muted-foreground md:hidden">
                          الحالة
                        </span>
                        <span
                          className={`px-2 py-1 text-xs rounded-full ${
                            commission.status === "PAID"
                              ? isDark
                                ? "bg-success/15 text-success"
                                : "bg-success/10 text-success"
                              : commission.status === "CONFIRMED"
                                ? isDark
                                  ? "bg-info/15 text-primary"
                                  : "bg-info/10 text-primary"
                                : isDark
                                  ? "bg-warning/15 text-warning"
                                  : "bg-warning/10 text-warning"
                          }`}
                        >
                          {commission.status === "PAID"
                            ? "مدفوع"
                            : commission.status === "CONFIRMED"
                              ? "مؤكد"
                              : "معلق"}
                        </span>
                      </td>
                      <td
                        className={`flex items-center justify-between gap-4 border-t pt-3 text-sm md:table-cell md:border-0 md:px-6 md:py-4 md:whitespace-nowrap ${isDark ? "border-border text-muted-foreground" : "border-border/50 text-muted-foreground"}`}
                      >
                        <span className="text-xs font-medium text-muted-foreground md:hidden">
                          التاريخ
                        </span>
                        <span>
                          {new Date(commission.createdAt).toLocaleDateString(
                            "ar-EG",
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p
              className={`text-center py-8 ${isDark ? "text-muted-foreground" : "text-muted-foreground"}`}
            >
              لا توجد عمولات بعد
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default AffiliateDashboard;
