import React, { useCallback, useEffect, useState } from "react";
import tiktokAdsService, {
  TikTokAdsStatus,
  TikTokInstantForm,
  TikTokLeadRow,
  TikTokReport
} from "../../../services/tiktokAdsService";

const todayIso = () => new Date().toISOString().slice(0, 10);

const fmtNum = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : new Intl.NumberFormat("en-US").format(value);

const fmtMoney = (value: number | null | undefined, suffix = "EGP") =>
  value === null || value === undefined ? "—" : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)} ${suffix}`;

const fmtPct = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `${value.toFixed(2)}%`;

type TabKey = "campaigns" | "forms" | "leads";

const TabButton: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active,
  onClick,
  children
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-3 py-2 text-sm border-b-2 -mb-px transition-colors ${
      active
        ? "border-accent text-foreground"
        : "border-transparent text-muted-foreground hover:text-foreground"
    }`}
  >
    {children}
  </button>
);

const Kpi: React.FC<{ label: string; value: string; hint?: string }> = ({ label, value, hint }) => (
  <div className="px-4 py-3 sm:px-5">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="mt-1 font-mono tabular-nums text-lg text-foreground">{value}</div>
    {hint ? <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div> : null}
  </div>
);

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-5 py-10 text-center text-sm text-muted-foreground">{children}</div>
);

const TikTokAdsDashboard: React.FC = () => {
  const [status, setStatus] = useState<TikTokAdsStatus | null>(null);
  const [report, setReport] = useState<TikTokReport | null>(null);
  const [forms, setForms] = useState<TikTokInstantForm[]>([]);
  const [leads, setLeads] = useState<TikTokLeadRow[]>([]);
  const [leadTotal, setLeadTotal] = useState(0);
  const [date, setDate] = useState(todayIso());
  const [tab, setTab] = useState<TabKey>("campaigns");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const state = params.get("tiktok");
    if (state === "connected") setError(`تم ربط الحساب — ${params.get("accounts") || "1"} حساب`);
    if (state === "error") setError(`فشل الربط: ${params.get("reason") || "خطأ غير معروف"}`);
  }, []);

  const handleConnect = async () => {
    setConnecting(true);
    setError(null);
    try {
      const { url } = await tiktokAdsService.startOAuth();
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر بدء الربط");
      setConnecting(false);
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const nextStatus = await tiktokAdsService.getStatus();
      setStatus(nextStatus);

      if (nextStatus.connected) {
        const [nextReport, nextForms, nextLeads] = await Promise.all([
          tiktokAdsService.getReport(date),
          tiktokAdsService.getForms(),
          tiktokAdsService.getLeads(50)
        ]);
        setReport(nextReport);
        setForms(nextForms);
        setLeads(nextLeads.leads);
        setLeadTotal(nextLeads.total);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل بيانات تيك توك");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      const result = await tiktokAdsService.syncLeads({ createCustomers: true });
      const nextLeads = await tiktokAdsService.getLeads(50);
      setLeads(nextLeads.leads);
      setLeadTotal(nextLeads.total);
      setError(
        `تمت المزامنة: ${result.fetched} ليد — جديد ${result.created}، محدّث ${result.updated}، عملاء جدد ${result.customersCreated}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشلت المزامنة");
    } finally {
      setSyncing(false);
    }
  };

  const totals = report?.totals;
  const activeConnection = status?.connections.find((c) => c.status === "ACTIVE");

  return (
    <div className="min-h-full bg-background">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-foreground">إعلانات تيك توك</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {activeConnection
                ? `${activeConnection.accountName || activeConnection.advertiserId} · ${activeConnection.advertiserId}`
                : "لا يوجد حساب إعلاني مرتبط"}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="h-9 rounded-lg border border-border/70 bg-card px-3 text-sm text-foreground"
            />
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing || !status?.connected}
              className="h-9 rounded-lg bg-petrol px-4 text-sm text-white transition active:scale-[0.97] disabled:opacity-50"
            >
              {syncing ? "جاري المزامنة…" : "مزامنة الليدز"}
            </button>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-lg border border-border/70 bg-card px-4 py-3 text-sm text-foreground">
            {error}
          </div>
        ) : null}

        <div className="mt-5 overflow-hidden rounded-xl border border-border/70 bg-card">
          {loading ? (
            <Empty>جاري التحميل…</Empty>
          ) : !status?.connected ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                اربط حساب TikTok for Business لعرض الأداء وسحب الليدز.
              </p>
              <button
                type="button"
                onClick={handleConnect}
                disabled={connecting}
                className="mt-4 h-9 rounded-lg bg-petrol px-4 text-sm text-white transition active:scale-[0.97] disabled:opacity-50"
              >
                {connecting ? "جاري التحويل…" : "ربط حساب TikTok"}
              </button>
              <p className="mt-3 text-[11px] text-muted-foreground">
                التفويض صالح 30 يومًا، وبعدها تحتاج إعادة الربط.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 divide-y divide-border/70 sm:grid-cols-4 sm:divide-y-0 sm:divide-x sm:rtl:divide-x-reverse">
                <Kpi label="الإنفاق" value={fmtMoney(totals?.spend)} />
                <Kpi label="الليدز" value={fmtNum(totals?.conversions)} />
                <Kpi label="تكلفة الليد" value={fmtMoney(totals?.cpl)} hint="CPL" />
                <Kpi label="نسبة النقر" value={fmtPct(report?.campaigns?.[0]?.ctr)} hint="CTR" />
              </div>

              <div className="flex items-center gap-1 border-t border-border/70 px-3">
                <TabButton active={tab === "campaigns"} onClick={() => setTab("campaigns")}>
                  الحملات
                </TabButton>
                <TabButton active={tab === "forms"} onClick={() => setTab("forms")}>
                  الفورمز ({forms.length})
                </TabButton>
                <TabButton active={tab === "leads"} onClick={() => setTab("leads")}>
                  الليدز ({fmtNum(leadTotal)})
                </TabButton>
              </div>

              {tab === "campaigns" ? (
                report?.campaigns?.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-muted-foreground">
                          <th className="px-4 py-2 text-start font-normal">الحملة</th>
                          <th className="px-4 py-2 text-end font-normal">الإنفاق</th>
                          <th className="px-4 py-2 text-end font-normal">الليدز</th>
                          <th className="px-4 py-2 text-end font-normal">CPL</th>
                          <th className="px-4 py-2 text-end font-normal">CTR</th>
                          <th className="px-4 py-2 text-end font-normal">نقرات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {report.campaigns.map((row) => (
                          <tr key={row.campaignId}>
                            <td className="px-4 py-2 font-mono text-xs text-muted-foreground">{row.campaignId}</td>
                            <td className="px-4 py-2 text-end font-mono tabular-nums">{fmtMoney(row.spend)}</td>
                            <td className="px-4 py-2 text-end font-mono tabular-nums">{fmtNum(row.conversions)}</td>
                            <td className="px-4 py-2 text-end font-mono tabular-nums">{fmtMoney(row.cpl)}</td>
                            <td className="px-4 py-2 text-end font-mono tabular-nums">{fmtPct(row.ctr)}</td>
                            <td className="px-4 py-2 text-end font-mono tabular-nums">{fmtNum(row.clicks)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty>لا توجد حملات نشطة في هذا اليوم.</Empty>
                )
              ) : null}

              {tab === "forms" ? (
                forms.length ? (
                  <ul className="divide-y divide-border/70">
                    {forms.map((form) => (
                      <li key={form.pageId} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm text-foreground">{form.title}</div>
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">{form.pageId}</div>
                        </div>
                        <span className="shrink-0 rounded-full border border-border/70 px-2 py-0.5 text-[11px] text-muted-foreground">
                          {form.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty>لا توجد Instant Forms.</Empty>
                )
              ) : null}

              {tab === "leads" ? (
                leads.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-muted-foreground">
                          <th className="px-4 py-2 text-start font-normal">الاسم</th>
                          <th className="px-4 py-2 text-start font-normal">الموبايل</th>
                          <th className="px-4 py-2 text-start font-normal">سن الطفل</th>
                          <th className="px-4 py-2 text-start font-normal">التاريخ</th>
                          <th className="px-4 py-2 text-start font-normal">العميل</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {leads.map((lead) => (
                          <tr key={lead.id}>
                            <td className="px-4 py-2 text-foreground">{lead.name || "—"}</td>
                            <td className="px-4 py-2 font-mono tabular-nums text-foreground" dir="ltr">
                              {lead.phone || "—"}
                            </td>
                            <td className="px-4 py-2 text-muted-foreground">{lead.childAge || "—"}</td>
                            <td className="px-4 py-2 font-mono text-xs text-muted-foreground" dir="ltr">
                              {lead.createdAtRaw ? new Date(lead.createdAtRaw).toISOString().slice(0, 16).replace("T", " ") : "—"}
                            </td>
                            <td className="px-4 py-2 text-xs text-muted-foreground">
                              {lead.customerId ? "مرتبط" : "غير مرتبط"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty>لا توجد ليدز — اضغط «مزامنة الليدز».</Empty>
                )
              ) : null}
            </>
          )}
        </div>

        {activeConnection?.tokenExpiresAt ? (
          <p className="mt-3 font-mono text-[11px] text-muted-foreground" dir="ltr">
            token expires {new Date(activeConnection.tokenExpiresAt).toISOString().slice(0, 16).replace("T", " ")}
          </p>
        ) : null}
      </div>
    </div>
  );
};

export default TikTokAdsDashboard;
