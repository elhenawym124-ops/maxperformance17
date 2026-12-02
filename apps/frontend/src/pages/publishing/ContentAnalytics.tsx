import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, ExternalLink, RefreshCcw } from "lucide-react";
import {
  Bar,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
} from "recharts";
import { toast } from "sonner";
import {
  getAnalytics,
  type SocialAnalytics,
} from "../../services/socialPublishingService";
import PublishingTabs from "./PublishingTabs";
import { extractErrorMessage, platformLabel } from "./publishingUtils";

const RANGES = [7, 30, 90] as const;

const shortDate = (value: string): string => {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short" }).format(date);
};

export default function ContentAnalytics() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [data, setData] = useState<SocialAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (range: number) => {
    setLoading(true);
    try {
      setData(await getAnalytics(range));
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  const chartData = useMemo(
    () => (data?.daily || []).map((row) => ({ ...row, label: shortDate(row.date) })),
    [data],
  );

  const cards = data
    ? [
        { label: "إجمالي المنشورات", value: data.totals.total },
        { label: "منشورة", value: data.totals.published + data.totals.partial },
        { label: "مجدولة", value: data.totals.scheduled },
        { label: "مسودات", value: data.totals.draft },
        { label: "فشلت", value: data.totals.failed },
      ]
    : [];

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-muted-foreground" />
              <h1 className="text-sm font-semibold text-foreground">تحليلات المحتوى</h1>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded border border-border/70 p-0.5">
                {RANGES.map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setDays(range)}
                    className={`min-h-8 rounded px-2.5 text-[11px] font-medium transition-colors ${
                      days === range
                        ? "bg-petrol text-on-petrol"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {range} يوم
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void load(days)}
                disabled={loading}
                aria-label="تحديث"
                className="inline-flex min-h-9 items-center gap-1.5 rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />
                تحديث
              </button>
            </div>
          </header>

          <PublishingTabs />

          <div className="grid grid-cols-2 border-b border-border/70 sm:grid-cols-5">
            {cards.map((card) => (
              <div key={card.label} className="border-e border-border/60 px-4 py-3 last:border-e-0">
                <p className="text-[10px] text-muted-foreground">{card.label}</p>
                <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {card.value}
                </p>
              </div>
            ))}
            {!data && (
              <div className="col-span-2 px-4 py-3 text-[11px] text-muted-foreground sm:col-span-5">
                {loading ? "جاري تحميل التحليلات…" : "لا توجد بيانات بعد."}
              </div>
            )}
          </div>

          <div className="grid gap-0 lg:grid-cols-[1.4fr_1fr]">
            <section className="border-b border-border/70 p-4 lg:border-b-0 lg:border-e">
              <h2 className="mb-3 text-xs font-semibold text-foreground">النشر اليومي</h2>
              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={28} />
                    <Tooltip
                      labelStyle={{ fontSize: 11 }}
                      contentStyle={{ fontSize: 11, direction: "rtl" }}
                    />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar dataKey="published" name="منشور" fill="var(--color-success)" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="scheduled" name="مجدول" fill="var(--color-muted-foreground)" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="failed" name="فشل" fill="var(--color-destructive)" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="p-4">
              <h2 className="mb-3 text-xs font-semibold text-foreground">حسب المنصة</h2>
              {data?.byPlatform.length ? (
                <div className="overflow-hidden rounded border border-border/70">
                  <table className="w-full text-[11px]">
                    <thead className="bg-muted/40 text-[10px] text-muted-foreground">
                      <tr>
                        <th className="px-2 py-1.5 text-start font-medium">المنصة</th>
                        <th className="px-2 py-1.5 text-center font-medium">الكل</th>
                        <th className="px-2 py-1.5 text-center font-medium">نُشر</th>
                        <th className="px-2 py-1.5 text-center font-medium">فشل</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byPlatform.map((row) => (
                        <tr key={row.platform} className="border-t border-border/60">
                          <td className="px-2 py-1.5 text-foreground">{platformLabel(row.platform)}</td>
                          <td className="px-2 py-1.5 text-center font-mono tabular-nums">{row.count}</td>
                          <td className="px-2 py-1.5 text-center font-mono tabular-nums text-success">
                            {row.published}
                          </td>
                          <td className="px-2 py-1.5 text-center font-mono tabular-nums text-destructive">
                            {row.failed}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">لا توجد وجهات نشر بعد.</p>
              )}

              <div className="mt-3 flex flex-wrap gap-2 text-[10px]">
                <Link
                  to="/facebook/insights"
                  className="inline-flex items-center gap-1 rounded border border-border/70 px-2 py-1 text-muted-foreground hover:text-foreground"
                >
                  <ExternalLink className="h-3 w-3" />
                  تحليلات فيسبوك التفصيلية
                </Link>
                <Link
                  to="/publishing/library?platform=instagram"
                  className="inline-flex items-center gap-1 rounded border border-border/70 px-2 py-1 text-muted-foreground hover:text-foreground"
                >
                  <ExternalLink className="h-3 w-3" />
                  وسائط إنستجرام
                </Link>
              </div>
            </section>
          </div>

          <section className="border-t border-border/70 p-4">
            <h2 className="mb-3 text-xs font-semibold text-foreground">أحدث المنشورات المنشورة</h2>
            {data?.topPosts.length ? (
              <div className="space-y-2">
                {data.topPosts.map((post) => (
                  <article
                    key={post.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/70 px-2.5 py-2"
                  >
                    <p className="min-w-0 flex-1 truncate text-[11px] text-foreground">
                      {post.body.trim() || "(بدون نص)"}
                    </p>
                    <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      {post.targets.map((target, index) =>
                        target.permalink ? (
                          <a
                            key={`${target.platform}-${index}`}
                            href={target.permalink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 hover:text-foreground"
                          >
                            {platformLabel(target.platform)}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ) : (
                          <span key={`${target.platform}-${index}`} className="rounded bg-muted px-1.5 py-0.5">
                            {platformLabel(target.platform)}
                          </span>
                        ),
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                لا توجد منشورات منشورة في هذه الفترة.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
