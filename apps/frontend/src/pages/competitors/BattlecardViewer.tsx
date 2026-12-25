import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, TrendingUp, TrendingDown, Minus, ShieldAlert, BarChart3, AlertTriangle, Sparkles, ExternalLink, RefreshCw, Cpu, MessageSquareWarning, Globe, History } from "lucide-react";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { apiClient } from "../../services/apiClient";
import CompetitorStatusBar, { type CompetitorStatus } from './CompetitorStatusBar';
import { updateCompetitorStatus } from './useCompetitorStatus';
import i18n from "../../i18n";

interface PriceComparisonRow {
  competitorProduct: string;
  competitorPrice: number | null;
  yourProduct: string | null;
  yourPrice: number | null;
  priceDiff: string | null;
}

interface StructuredPricing {
  price?: number | null;
  currency?: string;
  cycle?: string;
  monthlyPrice?: number | null;
  yearlyPrice?: number | null;
  notes?: string;
}

interface BattlecardData {
  competitor: {
    id: string;
    name: string;
    platform: string;
    url: string;
    status: CompetitorStatus;
    monthlyPrice?: number | null;
    yearlyPrice?: number | null;
    pricingNotes?: string | null;
    structuredPricing?: StructuredPricing | null;
  };
  metrics: {
    theirProducts: number;
    theirAds: number;
    yourProducts: number;
    priceComparisonCount: number;
  };
  lastReportDate: string | null;
  reportInsights: Record<string, unknown>;
  techStack?: string[];
  recentChanges?: Array<{ id?: string; type?: string; title?: string; detectedAt?: string }>;
  socialProfiles?: Array<{ platform: string; username?: string; followersCount?: number; engagementRate?: number; profileUrl?: string }>;
  sentimentHighlights?: Array<{ platform: string; overallScore?: number; sentimentLabel?: string; topNegativeKeywords?: string[]; topPositiveKeywords?: string[] }>;
  priceComparison: PriceComparisonRow[];
  gaps: { name: string; price: number }[];
}

const DiffBadge = ({ value }: { value: string | null }) => {
  if (value === null) {
    return <span className="font-mono text-muted-foreground text-xs">--</span>;
  }
  const num = parseFloat(value);
  if (num > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-destructive/10 text-destructive dark:text-destructive border border-destructive/20">
        <TrendingUp size={12} />
        <span>+{value}%</span>
      </span>
    );
  }
  if (num < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-success/10 text-success dark:text-success border border-success/20">
        <TrendingDown size={12} />
        <span>{value}%</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-muted/40 text-muted-foreground border border-border/60">
      <Minus size={12} />
      <span>0.0%</span>
    </span>
  );
};

const BattlecardViewer: React.FC = () => {
  const { t } = useTranslation();
  const { competitorId } = useParams<{ competitorId: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<BattlecardData | null>(null);

  const fetchBattlecard = () => {
    if (!competitorId) return;
    setLoading(true);
    apiClient
      .get<{ success: boolean; data: BattlecardData }>(
        `/api/v1/competitors/${competitorId}/battlecard?format=structured`
      )
      .then((res) => {
        if (res.data?.success && res.data?.data) {
          setData(res.data.data);
        } else {
          setData(null);
        }
      })
      .catch(() => {
        setData(null);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchBattlecard();
  }, [competitorId]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] bg-background text-foreground">
        <LoadingSpinner size="lg" />
        <span className="text-xs text-muted-foreground mt-3 font-mono">جاري تحميل بطاقة المعركة…</span>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 text-center text-muted-foreground bg-background min-h-[60vh] flex flex-col items-center justify-center">
        <ShieldAlert size={36} className="text-muted-foreground/60 mb-2" />
        <p className="text-sm font-semibold">{t("competitors.battlecard.noBattlecardData")}</p>
        <button
          onClick={() => navigate('/competitors')}
          className="mt-3 text-xs text-primary hover:underline font-mono"
        >
          Return to Competitors Overview
        </button>
      </div>
    );
  }

  const hasInsights = data.reportInsights && Object.keys(data.reportInsights).length > 0;

  return (
    <div dir={i18n.dir()} className="w-full min-h-screen bg-background text-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* Header Command Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/70">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(-1)}
              className="p-2 rounded-lg border border-border/60 hover:bg-muted/30 text-muted-foreground hover:text-foreground transition-colors"
              title={t('common.back')}
            >
              {i18n.dir() === 'rtl' ? <ArrowRight size={18} /> : <ArrowLeft size={18} />}
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight">
                  {t("competitors.battlecard.title")}: {data.competitor.name}
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                  غرفة العمليات
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Competitive intelligence briefing, pricing parity, and catalogue gaps
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-xs font-mono px-2 py-1 rounded bg-muted/30 border border-border/60 text-muted-foreground">
              {data.competitor.platform || "Direct Web"}
            </span>
            <CompetitorStatusBar
              currentStatus={data.competitor.status}
              competitorId={data.competitor.id}
              onChange={(newStatus) => updateCompetitorStatus(data.competitor.id, newStatus)}
              size="md"
            />
          </div>
        </div>

        {/* Telemetry Stats Ribbon */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 bg-card border border-border/70 rounded-xl p-3 shadow-xs">
          <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              {t("competitors.products")}
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-foreground mt-1">
              {data.metrics.theirProducts}
            </div>
            <div className="text-[10px] text-muted-foreground mt-0.5">Their active catalogue</div>
          </div>

          <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              Their Live Ads
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-info dark:text-info mt-1">
              {data.metrics.theirAds}
            </div>
            <div className="text-[10px] text-muted-foreground mt-0.5">Tracked creative campaigns</div>
          </div>

          <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              {t("competitors.battlecard.yourProduct")}
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-success dark:text-success mt-1">
              {data.metrics.yourProducts}
            </div>
            <div className="text-[10px] text-muted-foreground mt-0.5">Your store portfolio</div>
          </div>

          <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
            <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              {t("competitors.battlecard.priceComparison")}
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-primary mt-1">
              {data.metrics.priceComparisonCount}
            </div>
            <div className="text-[10px] text-muted-foreground mt-0.5">Compared SKU pairs</div>
          </div>
        </div>

        {/* Structured Pricing Baseline Card */}
        {data.competitor.structuredPricing && (
          <div className="bg-card border border-border/70 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-foreground">هيكل أسعار المنافس المعتمد (Baseline Pricing)</span>
                {(data.competitor.structuredPricing.price != null || !!data.competitor.monthlyPrice) && data.competitor.structuredPricing.cycle && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-success/10 text-success dark:text-success border border-success/20 font-semibold">
                    {data.competitor.structuredPricing.cycle === 'yearly' ? 'سنوي (Yearly)' : data.competitor.structuredPricing.cycle === 'one_time' ? 'دفعة واحدة (One-Time)' : 'شهري (Monthly)'}
                  </span>
                )}
              </div>
              {data.competitor.structuredPricing.notes && (
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {data.competitor.structuredPricing.notes}
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-end">
                <div className="text-[10px] text-muted-foreground uppercase font-mono">سعر الاشتراك/الباقة</div>
                <div className="text-base font-bold font-mono tabular-nums text-foreground">
                  {data.competitor.structuredPricing.price != null
                    ? `${Number(data.competitor.structuredPricing.price).toFixed(2)} ${data.competitor.structuredPricing.currency || 'EGP'}`
                    : data.competitor.monthlyPrice
                    ? `${Number(data.competitor.monthlyPrice).toFixed(2)} EGP`
                    : '--'}
                </div>
              </div>
              {data.competitor.yearlyPrice && (
                <div className="text-end border-r border-border/60 pe-3">
                  <div className="text-[10px] text-muted-foreground uppercase font-mono">الاشتراك السنوي</div>
                  <div className="text-base font-bold font-mono tabular-nums text-foreground">
                    {`${Number(data.competitor.yearlyPrice).toFixed(2)} ${data.competitor.structuredPricing.currency || 'EGP'}`}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Head-to-Head Price Parity Matrix */}
        <div className="bg-card border border-border/70 rounded-xl overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-muted/30 border-b border-border/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 size={15} className="text-primary" />
              <h2 className="text-xs font-bold text-foreground">
                {t("competitors.battlecard.priceComparison")}
              </h2>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">
              {data.priceComparison.length} Matched Pairs
            </span>
          </div>

          {data.priceComparison.length === 0 ? (
            <div className="p-8 text-center space-y-2 text-muted-foreground">
              <AlertTriangle size={20} className="text-warning mx-auto" />
              <p className="text-xs font-semibold text-foreground">لا توجد مقارنات أسعار متطابقة بعد</p>
              <p className="text-[11px] text-muted-foreground max-w-sm mx-auto leading-relaxed">
                تنبيه للمستخدم: مصفوفة مقارنة الأسعار تحتاج لمنتجات مسجلة للمنافس تطابق منتجات متجرك لعرض الفروق السعرية ونسب التغير. قم بتغذية منتجات المنافس لتفعيل المقارنة الفورية.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/15 border-b border-border/60 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4">{t("competitors.battlecard.yourProduct")}</th>
                    <th className="py-2.5 px-4">{t("competitors.battlecard.yourPrice")}</th>
                    <th className="py-2.5 px-4">{t("competitors.battlecard.theirProduct")}</th>
                    <th className="py-2.5 px-4">{t("competitors.battlecard.theirPrice")}</th>
                    <th className="py-2.5 px-4 text-end">{t("competitors.battlecard.diffPercent")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-medium">
                  {data.priceComparison.map((row, idx) => (
                    <tr key={idx} className="hover:bg-muted/10 transition-colors">
                      <td className="py-2.5 px-4 font-semibold text-foreground max-w-xs truncate">
                        {row.yourProduct || "--"}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-muted-foreground">
                        {row.yourPrice != null ? Number(row.yourPrice).toFixed(2) : "--"}
                      </td>
                      <td className="py-2.5 px-4 text-foreground max-w-xs truncate">
                        {row.competitorProduct}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-muted-foreground">
                        {row.competitorPrice != null ? Number(row.competitorPrice).toFixed(2) : "--"}
                      </td>
                      <td className="py-2.5 px-4 text-end">
                        <DiffBadge value={row.priceDiff} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Market Gaps & Insights Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

          {/* Market Gaps */}
          <div className="bg-card border border-border/70 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-border/60">
              <AlertTriangle size={15} className="text-warning" />
              <h3 className="text-xs font-bold text-foreground">
                {t("competitors.battlecard.marketGaps")}
              </h3>
            </div>

            {data.gaps.length === 0 ? (
              <div className="text-center text-muted-foreground py-8 text-xs">
                {t("competitors.noGaps")}
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                {data.gaps.map((gap, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-muted/20 border border-border/40 text-xs"
                  >
                    <span className="font-medium text-foreground truncate pe-2">{gap.name}</span>
                    <span className="font-mono tabular-nums font-bold text-warning dark:text-warning shrink-0">
                      {gap.price != null ? Number(gap.price).toFixed(2) : "--"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Report Insights */}
          <div className="bg-card border border-border/70 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-border/60">
              <Sparkles size={15} className="text-primary" />
              <h3 className="text-xs font-bold text-foreground">
                {t("competitors.insights")}
              </h3>
            </div>

            {hasInsights ? (
              <div className="grid grid-cols-2 gap-3 pt-1">
                {(data.reportInsights as any).newProducts != null && (
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
                    <div className="text-[10px] text-muted-foreground uppercase font-mono">
                      {t("competitors.newProducts")}
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-primary mt-1">
                      {(data.reportInsights as any).newProducts}
                    </div>
                  </div>
                )}
                {(data.reportInsights as any).priceChanges != null && (
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
                    <div className="text-[10px] text-muted-foreground uppercase font-mono">
                      {t("competitors.priceChanges")}
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-warning dark:text-warning mt-1">
                      {(data.reportInsights as any).priceChanges}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center text-muted-foreground py-8 text-xs">
                No active anomaly insights logged.
              </div>
            )}
          </div>

        </div>

        {/* Multi-Channel Intelligence Row (Tech Stack, Social Reach, Audience Pain Points & Recent Moves) */}
        {((data.techStack && data.techStack.length > 0) ||
          (data.socialProfiles && data.socialProfiles.length > 0) ||
          (data.sentimentHighlights && data.sentimentHighlights.length > 0) ||
          (data.recentChanges && data.recentChanges.length > 0)) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Tech Stack & Social Profiles */}
            <div className="bg-card border border-border/70 rounded-xl p-4 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-border/60">
                <Cpu size={15} className="text-primary" />
                <h3 className="text-xs font-bold text-foreground">التقنيات والحضور الرقمي</h3>
              </div>

              {data.techStack && data.techStack.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-muted-foreground">Tech & Marketing Stack</div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.techStack.map((tech) => (
                      <span
                        key={tech}
                        className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {data.socialProfiles && data.socialProfiles.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-muted-foreground">قنوات السوشيال المرصودة</div>
                  <div className="space-y-1.5">
                    {data.socialProfiles.map((sp, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs p-2 rounded-lg bg-muted/20 border border-border/40">
                        <div className="flex items-center gap-2">
                          <Globe size={13} className="text-muted-foreground" />
                          <span className="font-semibold capitalize">{sp.platform}</span>
                          {sp.username && <span className="text-muted-foreground font-mono text-[11px]">@{sp.username}</span>}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-foreground">
                          {Number(sp.followersCount || 0).toLocaleString()} متابع
                          {sp.engagementRate ? ` · ${sp.engagementRate}%` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Customer Pain Points & Recent Page Moves */}
            <div className="bg-card border border-border/70 rounded-xl p-4 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-border/60">
                <MessageSquareWarning size={15} className="text-warning" />
                <h3 className="text-xs font-bold text-foreground">نقاط ضعف المنافس وآخر التحركات</h3>
              </div>

              {data.sentimentHighlights && data.sentimentHighlights.some((s) => Array.isArray(s.topNegativeKeywords) && s.topNegativeKeywords.length > 0) && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-muted-foreground">شكاوى متكررة من عملاء المنافس (للمبيعات والإعلانات)</div>
                  <ul className="space-y-1.5 text-xs">
                    {data.sentimentHighlights.flatMap((s) => (s.topNegativeKeywords || []).slice(0, 3)).slice(0, 5).map((complaint, i) => (
                      <li key={i} className="p-2 rounded-lg bg-destructive/5 border border-destructive/20 text-foreground leading-relaxed">
                        «{complaint}»
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {data.recentChanges && data.recentChanges.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-muted-foreground">
                    <History size={11} />
                    <span>آخر التغييرات المرصودة</span>
                  </div>
                  <div className="space-y-1.5">
                    {data.recentChanges.slice(0, 4).map((chg, idx) => (
                      <div key={chg.id || idx} className="flex items-center justify-between gap-2 text-xs p-2 rounded-lg bg-muted/20 border border-border/40">
                        <span className="truncate font-medium">{chg.title}</span>
                        {chg.detectedAt && (
                          <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                            {new Date(chg.detectedAt).toLocaleDateString('ar-EG')}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default BattlecardViewer;
