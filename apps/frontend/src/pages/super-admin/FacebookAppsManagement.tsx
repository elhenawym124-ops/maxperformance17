import React, { useEffect, useState } from "react";
import {
  Layers,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Power,
  Edit2,
  Check,
  AlertCircle,
  RefreshCw,
  Plus,
  Key,
  ExternalLink,
  Lock
} from "lucide-react";
import { toast } from "sonner";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

interface MetaApp {
  id: string;
  key: "primary" | "growth" | string;
  appId: string;
  configId: string;
  appSecretRef: string;
  webhookVerifyTokenRef: string;
  isActive: boolean;
  hasSecretConfigured: boolean;
  hasVerifyTokenConfigured: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const FacebookAppsManagement: React.FC = () => {
  const [apps, setApps] = useState<MetaApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [editingApp, setEditingApp] = useState<MetaApp | null>(null);
  const [formAppId, setFormAppId] = useState("");
  const [formSecretRef, setFormSecretRef] = useState("");
  const [formConfigId, setFormConfigId] = useState("");
  const [formVerifyTokenRef, setFormVerifyTokenRef] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [isTestDialogOpen, setIsTestDialogOpen] = useState(false);

  const handleTestConnection = async (key: string) => {
    try {
      setActionLoading(`test-${key}`);
      const res = await fetch(buildApiUrl(`super-admin/platform/meta-apps/${key}/test-connection`), {
        method: "POST",
        headers: tokenManager.createAuthHeaders({ "Content-Type": "application/json" }),
      });
      const json = await res.json();
      setTestResult(json);
      setIsTestDialogOpen(true);
      if (json?.connected) {
        toast.success(`الاتصال بتطبيق ${key} ناجح وموثق`);
      } else {
        toast.warning(json?.message || `تعذر تأكيد الاتصال بتطبيق ${key}`);
      }
    } catch (err: any) {
      toast.error("خطأ أثناء اختبار الاتصال: " + err.message);
    } finally {
      setActionLoading(null);
    }
  };

  const fetchApps = async () => {
    try {
      setLoading(true);
      const res = await fetch(buildApiUrl("super-admin/platform/meta-apps"), {
        headers: tokenManager.createAuthHeaders({ "Content-Type": "application/json" }),
      });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setApps(json.data);
      } else {
        toast.error(json.message || "فشل تحميل قائمة التطبيقات");
      }
    } catch (err: any) {
      toast.error("خطأ في الاتصال بالخادم: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApps();
  }, []);

  const handleToggleActive = async (key: string, currentStatus: boolean) => {
    try {
      setActionLoading(key);
      const res = await fetch(buildApiUrl(`super-admin/platform/meta-apps/${key}/toggle`), {
        method: "PATCH",
        headers: tokenManager.createAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ isActive: !currentStatus }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`تم ${!currentStatus ? "تفعيل" : "تعطيل"} تطبيق ${key} بنجاح`);
        await fetchApps();
      } else {
        toast.error(json.message || "فشل تغيير حالة التطبيق");
      }
    } catch (err: any) {
      toast.error("خطأ أثناء تحديث الحالة: " + err.message);
    } finally {
      setActionLoading(null);
    }
  };

  const openEditDialog = (app: MetaApp) => {
    setEditingApp(app);
    setFormAppId(app.appId || "");
    setFormSecretRef(app.appSecretRef || "");
    setFormConfigId(app.configId || "");
    setFormVerifyTokenRef(app.webhookVerifyTokenRef || "");
    setFormIsActive(app.isActive);
    setIsDialogOpen(true);
  };

  const handleSaveApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApp) return;

    try {
      setActionLoading("save");
      const res = await fetch(buildApiUrl("super-admin/platform/meta-apps"), {
        method: "POST",
        headers: tokenManager.createAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          key: editingApp.key,
          appId: formAppId.trim(),
          appSecretRef: formSecretRef.trim(),
          configId: formConfigId.trim(),
          webhookVerifyTokenRef: formVerifyTokenRef.trim(),
          isActive: formIsActive,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`تم حفظ بيانات تطبيق ${editingApp.key} بنجاح`);
        setIsDialogOpen(false);
        await fetchApps();
      } else {
        toast.error(json.message || "فشل حفظ التطبيق");
      }
    } catch (err: any) {
      toast.error("خطأ أثناء الحفظ: " + err.message);
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/60">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-sm">
            <Layers className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              بنية تطبيقي Meta (Primary + Growth)
              <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                T13 Multi-App Registry
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              إدارة التطبيق الأساسي (Primary) وتطبيق النمو المتقدم (Growth) مع حماية أسرار الاعتماد في البيئة (Vault Refs).
            </p>
          </div>
        </div>

        <button
          onClick={fetchApps}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/80 bg-background hover:bg-muted text-xs font-medium transition-colors"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          تحديث السجل
        </button>
      </div>

      {/* Security Banner */}
      <div className="bg-amber-500/10 border border-warning/20 rounded-xl p-4 flex items-start gap-3">
        <ShieldAlert className="size-5 text-warning shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm leading-relaxed text-warning dark:text-warning">
          <strong>مبدأ الأمان الإلزامي:</strong> يتم تخزين <em>مراجع الأسرار فقط (Ref)</em> في قاعدة البيانات. لا يتم حفظ أو عرض أسرار التطبيقات كنص خام في السجل أو اللوج نهائيًا، وتُقرأ عند الاستدعاء مباشرة من متغيرات البيئة الآمنة (process.env / Vault).
        </div>
      </div>

      {/* Apps Cards Grid */}
      {loading ? (
        <div className="flex items-center justify-center min-h-[250px] border border-border/60 rounded-xl">
          <div className="flex flex-col items-center gap-2">
            <RefreshCw className="size-6 animate-spin text-muted-foreground" />
            <p className="text-xs text-muted-foreground">جاري تحميل سجل التطبيقات...</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {apps.map((app) => {
            const isPrimary = app.key === "primary";
            return (
              <div
                key={app.key}
                className={`relative rounded-xl border p-5 flex flex-col justify-between transition-all shadow-sm ${
                  app.isActive
                    ? "bg-card border-border/80 shadow-muted/5"
                    : "bg-muted/30 border-dashed border-border/70 opacity-80"
                }`}
              >
                <div>
                  {/* Top card bar */}
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div
                        className={`size-8 rounded-lg flex items-center justify-center ${
                          isPrimary
                            ? "bg-blue-500/10 text-primary border border-primary/20"
                            : "bg-purple-500/10 text-primary border border-primary/20"
                        }`}
                      >
                        <Lock className="size-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-bold capitalize">
                            تطبيق {app.key === "primary" ? "الأساسي (Primary)" : "النمو (Growth)"}
                          </h2>
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                              app.isActive
                                ? "bg-emerald-500/10 text-success dark:text-success border-success/20"
                                : "bg-zinc-500/10 text-foreground dark:text-muted-foreground border-border"
                            }`}
                          >
                            {app.isActive ? "نشط" : "معطّل"}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-mono">key: {app.key}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => openEditDialog(app)}
                      className="p-1.5 rounded-lg border border-border/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                      title="تعديل الإعدادات"
                    >
                      <Edit2 className="size-3.5" />
                    </button>
                  </div>

                  {/* Attributes */}
                  <div className="space-y-3 text-xs bg-muted/40 p-3.5 rounded-lg border border-border/50 font-mono">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">App ID:</span>
                      <span className="font-semibold text-foreground select-all">{app.appId || "غير محدد"}</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">App Secret Ref:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-foreground">{app.appSecretRef}</span>
                        {app.hasSecretConfigured ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-success bg-success/10 px-1.5 py-0.5 rounded border border-success/20">
                            <Check className="size-2.5" /> مضبوط بالبيئة
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] text-warning bg-warning/10 px-1.5 py-0.5 rounded border border-warning/20">
                            <AlertCircle className="size-2.5" /> ناقص
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Login Config ID:</span>
                      <span className="text-foreground select-all">{app.configId || "—"}</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Verify Token Ref:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-foreground">{app.webhookVerifyTokenRef}</span>
                        {app.hasVerifyTokenConfigured && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-success bg-success/10 px-1.5 py-0.5 rounded border border-success/20">
                            <Check className="size-2.5" /> مضبوط
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Controls */}
                <div className="pt-4 mt-4 border-t border-border/60 flex items-center justify-between">
                  <div className="text-[11px] text-muted-foreground">
                    {isPrimary ? (
                      <span>تطبيق الإنتاج الأساسي لكافة الحسابات</span>
                    ) : (
                      <span>مخصص لميزات النمو وحسابات Growth</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleTestConnection(app.key)}
                      disabled={actionLoading === `test-${app.key}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors"
                    >
                      <RefreshCw className={`size-3.5 ${actionLoading === `test-${app.key}` ? "animate-spin" : ""}`} />
                      {actionLoading === `test-${app.key}` ? "جاري الفحص..." : "فحص الاتصال والصلاحيات"}
                    </button>

                    <button
                      onClick={() => handleToggleActive(app.key, app.isActive)}
                      disabled={actionLoading === app.key}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        app.isActive
                          ? "border border-destructive/20 bg-destructive/10 text-destructive hover:bg-destructive/20"
                          : "border border-success/20 bg-success/10 text-success hover:bg-success/20"
                      }`}
                    >
                      <Power className="size-3.5" />
                      {app.isActive ? "تعطيل التطبيق" : "تفعيل التطبيق"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Feature Gating Information Card */}
      <div className="rounded-xl border border-border/70 bg-card p-5 space-y-3">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <ShieldCheck className="size-4 text-success" />
          ميزات تتطلب تطبيق Growth (Gating Protocol)
        </h3>
        <p className="text-xs text-muted-foreground leading-relaxed">
          في حال كان الاتصال على تطبيق Primary وحاول المستخدم الوصول لإحدى الميزات المتقدمة التالية، يرفض النظام الوصول بكود <code>REAUTH_REQUIRED</code> ويطلب إعادة ربط الصفحة على Growth:
        </p>
        <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs pt-1">
          <li className="p-2 rounded border border-border/60 bg-muted/30">✓ إعلانات النمو المتقدمة (Growth Ads)</li>
          <li className="p-2 rounded border border-border/60 bg-muted/30">✓ مساعد WhatsApp المشترك (Cross-Copilot)</li>
          <li className="p-2 rounded border border-border/60 bg-muted/30">✓ تحليل محادثات Messenger الذكي</li>
          <li className="p-2 rounded border border-border/60 bg-muted/30">✓ أتمتة الردود على المنشورات (Feed Bot)</li>
          <li className="p-2 rounded border border-border/60 bg-muted/30">✓ التخصيص التلقائي للإعلانات (Creative Opt)</li>
        </ul>
      </div>

      {/* Edit App Dialog */}
      {isDialogOpen && editingApp && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto" dir="rtl">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <h3 className="font-semibold text-sm">
                تعديل إعدادات تطبيق {editingApp.key}
              </h3>
              <button
                onClick={() => setIsDialogOpen(false)}
                className="text-muted-foreground hover:text-foreground text-xs"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveApp} className="space-y-3 text-xs">
              <div>
                <label className="block text-muted-foreground mb-1">App ID:</label>
                <input
                  type="text"
                  value={formAppId}
                  onChange={(e) => setFormAppId(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background font-mono text-xs focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div>
                <label className="block text-muted-foreground mb-1">
                  اسم مرجع السر (App Secret Env Ref):
                </label>
                <input
                  type="text"
                  value={formSecretRef}
                  onChange={(e) => setFormSecretRef(e.target.value)}
                  required
                  placeholder="مثال: FACEBOOK_APP_SECRET"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background font-mono text-xs focus:ring-1 focus:ring-primary outline-none"
                />
                <span className="text-[10px] text-warning mt-1 block">
                  * أدخل اسم متغير البيئة فقط، ممنوع إدخال السر الفعلي هنا.
                </span>
              </div>

              <div>
                <label className="block text-muted-foreground mb-1">Login Config ID:</label>
                <input
                  type="text"
                  value={formConfigId}
                  onChange={(e) => setFormConfigId(e.target.value)}
                  placeholder="اختياري"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background font-mono text-xs focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div>
                <label className="block text-muted-foreground mb-1">
                  اسم مرجع رمز تحقق الويب هوك (Verify Token Ref):
                </label>
                <input
                  type="text"
                  value={formVerifyTokenRef}
                  onChange={(e) => setFormVerifyTokenRef(e.target.value)}
                  placeholder="مثال: FACEBOOK_WEBHOOK_VERIFY_TOKEN"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background font-mono text-xs focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="app-is-active"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary"
                />
                <label htmlFor="app-is-active" className="cursor-pointer">
                  التطبيق مفعل وجاهز للاستقبال
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/60">
                <button
                  type="button"
                  onClick={() => setIsDialogOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={actionLoading === "save"}
                  className="px-4 py-1.5 rounded-lg bg-primary hover:bg-primary text-white text-xs font-medium transition-colors"
                >
                  {actionLoading === "save" ? "جاري الحفظ..." : "حفظ التغييرات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Test Connection & Permissions Modal */}
      {isTestDialogOpen && testResult && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden" dir="rtl">
            <div className="flex items-center justify-between p-4 border-b border-border/60 bg-muted/20">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm">نتائج فحص الاتصال واعتماد الصلاحيات</h3>
                {testResult.connected ? (
                  <span className="text-[10px] bg-success/10 text-success border border-success/20 px-2 py-0.5 rounded-full font-bold">
                    متصل بنجاح ✓
                  </span>
                ) : (
                  <span className="text-[10px] bg-destructive/10 text-destructive border border-destructive/20 px-2 py-0.5 rounded-full font-bold">
                    فشل الاتصال ✕
                  </span>
                )}
              </div>
              <button
                onClick={() => setIsTestDialogOpen(false)}
                className="text-muted-foreground hover:text-foreground text-xs p-1"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="flex items-center justify-between bg-muted/40 p-3 rounded-lg border border-border/50 text-[11px]">
                <div>
                  <span className="text-muted-foreground">التطبيق: </span>
                  <strong className="text-foreground">{testResult.appName || testResult.key}</strong>
                  <span className="text-muted-foreground mx-2">|</span>
                  <span className="text-muted-foreground">App ID: </span>
                  <span className="font-mono">{testResult.appId}</span>
                </div>
                {testResult.checkedAt && (
                  <span className="text-muted-foreground">
                    {new Date(testResult.checkedAt).toLocaleString("ar-EG")}
                  </span>
                )}
              </div>

              {testResult.message && (
                <div
                  className={`p-3 rounded-lg border leading-relaxed ${
                    testResult.connected
                      ? "bg-emerald-500/10 border-success/20 text-success dark:text-success"
                      : "bg-amber-500/10 border-warning/20 text-warning dark:text-warning"
                  }`}
                >
                  {testResult.message}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-primary" />
                  حالة اعتماد صلاحيات Meta (App Review & Scope Access Levels)
                </h4>

                <div className="grid grid-cols-1 gap-2 pt-1">
                  {testResult.permissions?.map((p: any) => {
                    const isApproved = p.status === "approved";
                    const isStandardOnly = p.status === "standard_only";
                    const isPending = p.status === "pending_review";

                    return (
                      <div
                        key={p.permission}
                        className="p-2.5 rounded-lg border bg-card hover:bg-muted/30 transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <code className="font-mono font-semibold text-[11px] text-foreground">
                              {p.permission}
                            </code>
                            <span className="text-[10px] py-0 px-1.5 font-normal rounded border bg-muted/40 text-muted-foreground">
                              {p.category}
                            </span>
                          </div>

                          <div>
                            {isApproved && (
                              <span className="bg-emerald-500/10 text-success dark:text-success border border-success/20 px-2 py-0.5 rounded text-[10px] font-medium">
                                معتمد (Advanced Access)
                              </span>
                            )}
                            {isStandardOnly && (
                              <span className="bg-amber-500/10 text-warning dark:text-warning border border-warning/20 px-2 py-0.5 rounded text-[10px] font-medium">
                                وصول قياسي فقط (Standard Access)
                              </span>
                            )}
                            {isPending && (
                              <span className="bg-blue-500/10 text-primary dark:text-primary border border-primary/20 px-2 py-0.5 rounded text-[10px] font-medium">
                                قيد المراجعة (Pending Meta)
                              </span>
                            )}
                            {!isApproved && !isStandardOnly && !isPending && (
                              <span className="bg-zinc-500/10 text-foreground dark:text-muted-foreground border border-border px-2 py-0.5 rounded text-[10px]">
                                غير مطلوب
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="text-[11px] text-muted-foreground">{p.description}</p>

                        {p.note && (
                          <p className="text-[10px] text-warning dark:text-warning bg-warning/10 p-1.5 rounded border border-warning/20 mt-1">
                            ⚠️ {p.note}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-border/60 flex justify-end bg-muted/10">
              <button
                onClick={() => setIsTestDialogOpen(false)}
                className="px-4 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs transition-colors"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FacebookAppsManagement;
