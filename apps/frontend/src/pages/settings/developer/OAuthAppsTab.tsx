import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowPathIcon, CurrencyDollarIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getDirection } from "../../../i18n";
import { devFetch } from "./devApi";
import { getDevStrings } from "./devI18n";
import {
  DevOAuthApp,
  DevOAuthAppEarningsSummary,
  DevOAuthInstallation,
  DevOAuthPayoutRequestRow,
  DevPublicOAuthApp,
  DevScopeDef,
} from "./devTypes";
import KeyRevealDialog from "./KeyRevealDialog";

const formatAppPriceBadge = (
  pricingModel: string | undefined,
  price: number | undefined,
  trialDays: number | undefined,
  currency = "EGP",
  lang = "ar",
): string => {
  const model = String(pricingModel || "FREE").toUpperCase();
  const numPrice = Number(price || 0);
  if (model === "FREE" || numPrice <= 0) {
    return lang === "en" ? "Free" : "مجاني";
  }
  const cycle =
    model === "MONTHLY"
      ? (lang === "en" ? "/mo" : "/شهرياً")
      : (lang === "en" ? "one-time" : "مرة واحدة");
  const trialText =
    model === "MONTHLY" && Number(trialDays || 0) > 0
      ? ` · ${trialDays}${lang === "en" ? "d trial" : " يوم تجربة"}`
      : "";
  return `${numPrice} ${currency} ${cycle}${trialText}`;
};

const OAuthAppsTab: React.FC = () => {
  const { i18n } = useTranslation();
  const lang = i18n.language;
  const s = useMemo(() => getDevStrings(lang), [lang]);

  const [apps, setApps] = useState<DevOAuthApp[]>([]);
  const [installations, setInstallations] = useState<DevOAuthInstallation[]>([]);
  const [directoryApps, setDirectoryApps] = useState<DevPublicOAuthApp[]>([]);
  const [scopes, setScopes] = useState<DevScopeDef[]>([]);
  const [earningsSummary, setEarningsSummary] = useState<DevOAuthAppEarningsSummary | null>(null);
  const [payoutRequests, setPayoutRequests] = useState<DevOAuthPayoutRequestRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [redirectUrisText, setRedirectUrisText] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["products:read", "orders:read"]);
  const [pricingModel, setPricingModel] = useState<"FREE" | "ONE_TIME" | "MONTHLY">("FREE");
  const [priceInput, setPriceInput] = useState("250");
  const [trialDaysInput, setTrialDaysInput] = useState("7");
  const [pricingApp, setPricingApp] = useState<DevOAuthApp | null>(null);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState("200");
  const [payoutMethod, setPayoutMethod] = useState<"INSTAPAY" | "VODAFONE_CASH" | "BANK_TRANSFER">("INSTAPAY");
  const [accountHolder, setAccountHolder] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [appsRes, instRes, scopesRes, dirRes, earnRes] = await Promise.all([
        devFetch<{ apps: DevOAuthApp[] }>("/apps"),
        devFetch<{ installations: DevOAuthInstallation[] }>("/apps/installed"),
        devFetch<{ scopes: DevScopeDef[] }>("/scopes"),
        devFetch<{ apps: DevPublicOAuthApp[] }>("/apps/directory").catch(() => ({ apps: [] })),
        devFetch<{
          summary?: DevOAuthAppEarningsSummary;
          payoutRequests?: DevOAuthPayoutRequestRow[];
        }>("/apps/earnings").catch(() => null),
      ]);
      setApps(appsRes.apps || []);
      setInstallations(instRes.installations || []);
      setDirectoryApps(dirRes.apps || []);
      setScopes((scopesRes.scopes || []).filter((sc) => sc.key !== "agents:write"));
      setEarningsSummary(earnRes?.summary || null);
      setPayoutRequests(earnRes?.payoutRequests || []);
    } catch (err) {
      toast.error((err as Error).message || s.common.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [s.common.loadFailed]);

  useEffect(() => {
    void load();
  }, [load]);

  const buildPricingPayload = () => ({
    pricingModel,
    price: pricingModel === "FREE" ? 0 : Number(priceInput),
    trialDays: pricingModel === "MONTHLY" ? Number(trialDaysInput || 0) : 0,
  });

  const handleCreate = async () => {
    const uris = redirectUrisText
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean);
    if (!name.trim() || uris.length === 0) return;
    setBusy(true);
    try {
      const res = await devFetch<{ app: DevOAuthApp }>("/apps", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          redirectUris: uris,
          scopes: selectedScopes,
          ...buildPricingPayload(),
        }),
      });
      setCreateOpen(false);
      setName("");
      setDescription("");
      setRedirectUrisText("");
      setPricingModel("FREE");
      if (res.app?.clientSecretOnce) {
        setRevealedSecret(res.app.clientSecretOnce);
      }
      toast.success("تم تسجيل التطبيق بنجاح");
      await load();
    } catch (err) {
      toast.error((err as Error).message || s.common.loadFailed);
    } finally {
      setBusy(false);
    }
  };

  const openPricingDialog = (app: DevOAuthApp) => {
    const model = String(app.pricingModel || "FREE").toUpperCase();
    setPricingModel(model === "ONE_TIME" || model === "MONTHLY" ? model : "FREE");
    setPriceInput(String(Number(app.price || 250) || 250));
    setTrialDaysInput(String(Number(app.trialDays ?? 7)));
    setPricingApp(app);
  };

  const handleSavePricing = async () => {
    if (!pricingApp) return;
    setBusy(true);
    try {
      await devFetch(`/apps/${pricingApp.id}/pricing`, {
        method: "PATCH",
        body: JSON.stringify(buildPricingPayload()),
      });
      toast.success(lang === "en" ? "App pricing updated" : "تم تحديث تسعير التطبيق");
      setPricingApp(null);
      await load();
    } catch (err) {
      toast.error((err as Error).message || s.common.loadFailed);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPayout = async () => {
    setBusy(true);
    try {
      await devFetch("/apps/payout-requests", {
        method: "POST",
        body: JSON.stringify({
          amount: Number(payoutAmount),
          method: payoutMethod,
          accountHolder: accountHolder.trim(),
          accountNumber: accountNumber.trim(),
        }),
      });
      toast.success(lang === "en" ? "Payout request submitted" : "تم إرسال طلب سحب الأرباح");
      setPayoutOpen(false);
      await load();
    } catch (err) {
      toast.error((err as Error).message || s.common.loadFailed);
    } finally {
      setBusy(false);
    }
  };

  const handleRotateSecret = async (app: DevOAuthApp) => {
    if (!window.confirm("سيتم إلغاء Client Secret القديم فوراً. هل تريد المتابعة؟")) return;
    try {
      const res = await devFetch<{ app: DevOAuthApp }>(`/apps/${app.id}/rotate-secret`, { method: "POST" });
      if (res.app?.clientSecretOnce) {
        setRevealedSecret(res.app.clientSecretOnce);
      }
      toast.success("تم تدوير Client Secret");
      await load();
    } catch (err) {
      toast.error((err as Error).message || s.common.loadFailed);
    }
  };

  const handleDeleteApp = async (appId: string) => {
    if (!window.confirm(s.common.confirmDelete)) return;
    try {
      await devFetch(`/apps/${appId}`, { method: "DELETE" });
      await load();
    } catch (err) {
      toast.error((err as Error).message || s.common.loadFailed);
    }
  };

  const handleRevokeInstall = async (installationId: string) => {
    if (!window.confirm("إلغاء وصول هذا التطبيق لحساب شركتك؟")) return;
    try {
      await devFetch(`/apps/installed/${installationId}`, { method: "DELETE" });
      toast.success("تم إلغاء تثبيت التطبيق");
      await load();
    } catch (err) {
      toast.error((err as Error).message || s.common.loadFailed);
    }
  };

  const handleSubmitForReview = async (app: DevOAuthApp) => {
    try {
      await devFetch(`/apps/${app.id}/submit-review`, {
        method: "POST",
        body: JSON.stringify({ description: app.description }),
      });
      toast.success(
        lang === "en" ? "Submitted for public App Directory review" : "تم إرسال التطبيق للمراجعة للنشر العام",
      );
      await load();
    } catch (err) {
      toast.error((err as Error).message || s.common.loadFailed);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            {lang === "en" ? "Third-party OAuth 2.0 Apps" : "تطبيقات OAuth 2.0 للطرف الثالث"}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {lang === "en"
              ? "Register external apps with Client ID / Secret and Shopify-style merchant consent screen (/oauth/authorize)."
              : "سجّل تطبيقك الخارجي واحصل على Client ID / Secret مع شاشة موافقة للمتاجر عبر /oauth/authorize."}
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <PlusIcon className="h-4 w-4" />
          <span className="ms-1">{lang === "en" ? "Register App" : "تسجيل تطبيق جديد"}</span>
        </Button>
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{s.common.loading}</p>
      ) : (
        <>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              {lang === "en" ? "Your Registered Apps" : "التطبيقات المسجلة"}
            </h3>
            {apps.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-8 px-4 text-center text-sm text-muted-foreground">
                {lang === "en"
                  ? "No OAuth apps registered yet. New apps start in Private mode and can be submitted for Public App Directory review."
                  : "لا توجد تطبيقات OAuth مسجلة بعد. أي تطبيق جديد يبدأ كتطبيق خاص ويمكنك تقديمه لاحقاً للنشر العام."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {apps.map((app) => (
                  <div key={app.id} className="rounded-lg border border-border p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-foreground">{app.name}</p>
                          <Badge
                            variant={
                              app.reviewStatus === "APPROVED"
                                ? "default"
                                : app.reviewStatus === "REJECTED"
                                  ? "destructive"
                                  : "secondary"
                            }
                            className="text-[10px]"
                          >
                            {app.reviewStatus === "IN_REVIEW"
                              ? (lang === "en" ? "In Review" : "قيد المراجعة")
                              : app.reviewStatus === "APPROVED"
                                ? (lang === "en" ? "Public Approved" : "منشور بالمتجر")
                                : app.reviewStatus === "REJECTED"
                                  ? (lang === "en" ? "Rejected" : "مرفوض")
                                  : (lang === "en" ? "Private App" : "تطبيق خاص")}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {formatAppPriceBadge(app.pricingModel, app.price, app.trialDays, app.currency, lang)}
                          </Badge>
                        </div>
                        {app.description && <p className="text-xs text-muted-foreground">{app.description}</p>}
                        {app.reviewStatus === "REJECTED" && app.reviewNotes && (
                          <p className="mt-1 text-[11px] text-destructive">
                            {lang === "en" ? "Review Notes:" : "ملاحظات المراجعة:"} {app.reviewNotes}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(!app.reviewStatus || app.reviewStatus === "PRIVATE" || app.reviewStatus === "REJECTED") && (
                          <Button variant="outline" size="sm" onClick={() => void handleSubmitForReview(app)}>
                            {lang === "en" ? "Submit for Public Review" : "تقديم للنشر العام"}
                          </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => openPricingDialog(app)}>
                          <CurrencyDollarIcon className="h-3.5 w-3.5 me-1" />
                          {lang === "en" ? "Pricing" : "التسعير"}
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => void handleRotateSecret(app)}>
                          <ArrowPathIcon className="h-3.5 w-3.5 me-1" />
                          {lang === "en" ? "Rotate Secret" : "تدوير المفتاح السري"}
                        </Button>
                        <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void handleDeleteApp(app.id)}>
                          <TrashIcon className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono" dir="ltr">
                      <div className="rounded bg-muted px-2.5 py-1.5">Client ID: {app.clientId}</div>
                      <div className="rounded bg-muted px-2.5 py-1.5">Secret: {app.maskedClientSecret}</div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {app.scopes.map((sc) => (
                        <Badge key={sc} variant="secondary" className="font-mono text-[10px]">
                          {sc}
                        </Badge>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground font-mono truncate" dir="ltr">
                      Consent URL: /oauth/authorize?client_id={app.clientId}&amp;redirect_uri={encodeURIComponent(app.redirectUris[0] || "")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              {lang === "en" ? "Installed Apps in This Store" : "التطبيقات المثبتة في متجرك"}
            </h3>
            {installations.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                {lang === "en" ? "No external OAuth apps currently installed." : "لا توجد تطبيقات خارجية مرتبطة حالياً."}
              </p>
            ) : (
              <div className="space-y-2">
                {installations.map((inst) => (
                  <div key={inst.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-xs">
                    <div>
                      <p className="font-semibold text-foreground">{inst.appName}</p>
                      <p className="text-muted-foreground font-mono text-[11px]">{inst.scopes.join(", ")}</p>
                    </div>
                    <Button variant="outline" size="sm" className="text-destructive" onClick={() => void handleRevokeInstall(inst.id)}>
                      {lang === "en" ? "Uninstall / Revoke" : "إلغاء الربط"}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              {lang === "en" ? "Approved Public App Directory" : "دليل التطبيقات العامة المعتمدة"}
            </h3>
            {directoryApps.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-6 px-4 text-center text-xs text-muted-foreground">
                {lang === "en"
                  ? "No public apps approved in the directory yet. Approved apps appear here for merchants to install with one click."
                  : "لا توجد تطبيقات عامة منشورة في الدليل بعد. عند اعتماد أي تطبيق يظهر هنا ليتمكن التجار من تثبيته مباشرة."}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {directoryApps.map((app) => (
                  <div key={app.id} className="rounded-lg border border-border p-3 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground">{app.name}</p>
                        {app.description && (
                          <p className="text-[11px] text-muted-foreground">{app.description}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {formatAppPriceBadge(app.pricingModel, app.price, app.trialDays, app.currency, lang)}
                        </Badge>
                        <Badge variant="default" className="text-[10px]">
                          {lang === "en" ? "Verified" : "معتمد"}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {app.scopes.slice(0, 4).map((sc) => (
                        <span key={sc} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                          {sc}
                        </span>
                      ))}
                    </div>
                    {app.redirectUri && (
                      <a
                        href={`/oauth/authorize?client_id=${encodeURIComponent(app.clientId)}&redirect_uri=${encodeURIComponent(app.redirectUri)}`}
                        className="inline-flex items-center rounded-md border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                      >
                        {lang === "en" ? "Install in Store" : "تثبيت في متجرك"}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {earningsSummary && (
            <section className="rounded-lg border border-border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {lang === "en"
                      ? "App Billing & Developer Earnings (85% Share)"
                      : "فوترة وأرباح التطبيقات (صافي 85% للمطور)"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {lang === "en"
                      ? `Escrow hold: ${earningsSummary.holdDays} days · Min payout: ${earningsSummary.minPayoutAmount} EGP`
                      : `فترة حجز الأمان: ${earningsSummary.holdDays} يوم · الحد الأدنى للسحب: ${earningsSummary.minPayoutAmount} ج.م`}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={earningsSummary.availableBalance < earningsSummary.minPayoutAmount}
                  onClick={() => {
                    setPayoutAmount(String(Math.max(earningsSummary.minPayoutAmount, Math.floor(earningsSummary.availableBalance))));
                    setPayoutOpen(true);
                  }}
                >
                  {lang === "en" ? "Request App Payout" : "طلب سحب الأرباح"}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                <div className="rounded-md border border-border/70 bg-muted/20 p-2.5">
                  <div className="text-muted-foreground">{lang === "en" ? "Gross Sales" : "إجمالي المبيعات"}</div>
                  <div className="mt-1 text-base font-semibold tabular-nums">{earningsSummary.grossRevenue} ج.م</div>
                </div>
                <div className="rounded-md border border-border/70 bg-muted/20 p-2.5">
                  <div className="text-muted-foreground">{lang === "en" ? "Net Share (85%)" : "صافي الأرباح (85%)"}</div>
                  <div className="mt-1 text-base font-semibold tabular-nums text-emerald-700">{earningsSummary.netEarnings} ج.م</div>
                </div>
                <div className="rounded-md border border-border/70 bg-muted/20 p-2.5">
                  <div className="text-muted-foreground">{lang === "en" ? "Held (14d)" : "محجوز للضمان (14 يوم)"}</div>
                  <div className="mt-1 text-base font-semibold tabular-nums">{earningsSummary.pendingHoldBalance} ج.م</div>
                </div>
                <div className="rounded-md border border-border/70 bg-muted/20 p-2.5">
                  <div className="text-muted-foreground">{lang === "en" ? "Available" : "المتاح للسحب"}</div>
                  <div className="mt-1 text-base font-semibold tabular-nums text-primary">{earningsSummary.availableBalance} ج.م</div>
                </div>
              </div>
              {payoutRequests.length > 0 && (
                <div className="text-xs text-muted-foreground">
                  {lang === "en" ? "Recent payouts:" : "آخر طلبات السحب:"}{" "}
                  {payoutRequests.slice(0, 3).map((p) => `${p.amount} ج.م (${p.status})`).join(" · ")}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent dir={getDirection()} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{lang === "en" ? "Register OAuth App" : "تسجيل تطبيق OAuth جديد"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>{s.common.name}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="MaxP Sync Connector" />
            </div>
            <div className="space-y-1">
              <Label>{lang === "en" ? "Description" : "الوصف"}</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="ERP & warehouse connector" />
            </div>
            <div className="space-y-1">
              <Label>
                {lang === "en"
                  ? "Redirect URIs (comma or newline separated)"
                  : "روابط إعادة التوجيه Redirect URIs (مفصولة بسطر أو فاصلة)"}
              </Label>
              <Input
                value={redirectUrisText}
                onChange={(e) => setRedirectUrisText(e.target.value)}
                placeholder="https://app.example.com/oauth/callback"
                dir="ltr"
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{s.keys.scopesLabel}</Label>
              <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                {scopes.map((sc) => (
                  <label key={sc.key} className="flex items-center gap-2 text-xs cursor-pointer">
                    <Checkbox
                      checked={selectedScopes.includes(sc.key)}
                      onCheckedChange={(checked) =>
                        setSelectedScopes((prev) =>
                          checked === true ? [...new Set([...prev, sc.key])] : prev.filter((k) => k !== sc.key),
                        )
                      }
                    />
                    <span className="font-mono">{sc.key}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-3">
              <div className="flex items-center justify-between text-xs">
                <Label>{lang === "en" ? "App Pricing Plan" : "خطة تسعير التطبيق"}</Label>
                {pricingModel !== "FREE" && Number(priceInput) >= 50 && (
                  <span className="text-[11px] font-medium text-emerald-700">
                    {lang === "en" ? "Net (85%):" : "صافي ربحك (85%):"}{" "}
                    {Math.round(Number(priceInput) * 0.85)} ج.م
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={pricingModel}
                  onChange={(e) => setPricingModel(e.target.value as "FREE" | "ONE_TIME" | "MONTHLY")}
                  className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="FREE">{lang === "en" ? "Free" : "مجاني"}</option>
                  <option value="ONE_TIME">{lang === "en" ? "One-time (EGP)" : "شراء لمرة واحدة"}</option>
                  <option value="MONTHLY">{lang === "en" ? "Monthly Sub (EGP)" : "اشتراك شهري"}</option>
                </select>
                {pricingModel !== "FREE" && (
                  <Input
                    type="number"
                    min={50}
                    max={50000}
                    dir="ltr"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder="Price (50-50000)"
                    className="h-9 text-xs"
                  />
                )}
                {pricingModel === "MONTHLY" && (
                  <Input
                    type="number"
                    min={0}
                    max={30}
                    dir="ltr"
                    value={trialDaysInput}
                    onChange={(e) => setTrialDaysInput(e.target.value)}
                    placeholder="Trial days (0-30)"
                    className="h-9 text-xs"
                  />
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={busy}>
              {s.common.cancel}
            </Button>
            <Button onClick={() => void handleCreate()} disabled={busy || !name.trim() || !redirectUrisText.trim()}>
              {busy ? s.common.loading : s.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(pricingApp)} onOpenChange={(open) => !open && setPricingApp(null)}>
        <DialogContent dir={getDirection()} className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {lang === "en" ? "Update App Pricing" : "تعديل تسعير التطبيق"} — {pricingApp?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>{lang === "en" ? "Billing Model" : "نموذج الفوترة"}</Label>
              <select
                value={pricingModel}
                onChange={(e) => setPricingModel(e.target.value as "FREE" | "ONE_TIME" | "MONTHLY")}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="FREE">{lang === "en" ? "Free" : "مجاني"}</option>
                <option value="ONE_TIME">{lang === "en" ? "One-time (EGP)" : "دفعة واحدة"}</option>
                <option value="MONTHLY">{lang === "en" ? "Monthly Subscription (EGP)" : "اشتراك شهري"}</option>
              </select>
            </div>
            {pricingModel !== "FREE" && (
              <div className="space-y-1">
                <Label>{lang === "en" ? "Price (50–50,000 EGP)" : "السعر (50–50,000 ج.م)"}</Label>
                <Input
                  type="number"
                  min={50}
                  max={50000}
                  dir="ltr"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                />
              </div>
            )}
            {pricingModel === "MONTHLY" && (
              <div className="space-y-1">
                <Label>{lang === "en" ? "Free Trial Days (0–30)" : "أيام التجربة المجانية (0–30)"}</Label>
                <Input
                  type="number"
                  min={0}
                  max={30}
                  dir="ltr"
                  value={trialDaysInput}
                  onChange={(e) => setTrialDaysInput(e.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPricingApp(null)} disabled={busy}>
              {s.common.cancel}
            </Button>
            <Button onClick={() => void handleSavePricing()} disabled={busy}>
              {busy ? s.common.loading : s.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={payoutOpen} onOpenChange={setPayoutOpen}>
        <DialogContent dir={getDirection()} className="max-w-md">
          <DialogHeader>
            <DialogTitle>{lang === "en" ? "Request App Earnings Payout" : "طلب سحب أرباح التطبيقات"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>{lang === "en" ? "Amount (EGP)" : "المبلغ (ج.م)"}</Label>
              <Input type="number" min={200} dir="ltr" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>{lang === "en" ? "Payout Method" : "وسيلة السحب"}</Label>
              <select
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value as "INSTAPAY" | "VODAFONE_CASH" | "BANK_TRANSFER")}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="INSTAPAY">InstaPay</option>
                <option value="VODAFONE_CASH">Vodafone Cash</option>
                <option value="BANK_TRANSFER">{lang === "en" ? "Bank Transfer" : "تحويل بنكي"}</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>{lang === "en" ? "Account Holder" : "اسم المستفيد"}</Label>
              <Input value={accountHolder} onChange={(e) => setAccountHolder(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>{lang === "en" ? "Account / Wallet Number" : "رقم الحساب / المحفظة / InstaPay"}</Label>
              <Input dir="ltr" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayoutOpen(false)} disabled={busy}>
              {s.common.cancel}
            </Button>
            <Button
              onClick={() => void handleRequestPayout()}
              disabled={busy || !accountHolder.trim() || accountNumber.trim().length < 4}
            >
              {busy ? s.common.loading : (lang === "en" ? "Submit Request" : "إرسال الطلب")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <KeyRevealDialog
        open={Boolean(revealedSecret)}
        onOpenChange={(open) => !open && setRevealedSecret(null)}
        rawKey={revealedSecret || ""}
        title={lang === "en" ? "Client Secret (shown once)" : "المفتاح السري للتطبيق (يُعرض مرة واحدة)"}
        note={lang === "en" ? "Copy and store this Client Secret on your app server now." : "انسخ المفتاح السري واحفظه في خادم تطبيقك الآن."}
      />
    </div>
  );
};

export default OAuthAppsTab;
