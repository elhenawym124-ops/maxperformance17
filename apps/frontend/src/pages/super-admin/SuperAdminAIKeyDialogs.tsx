import React, { useMemo, useState } from "react";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";
import { Eye, EyeOff, Check, X, Loader2, FlaskConical, RotateCcw } from "lucide-react";
import { tToast } from "../../utils/i18n-toast";
import { aiAdminService } from "../../services/aiAdminService";
import type { AiKey, AiKeyUpdatePayload, AiProvider, AiTestResult, CreateAiKeyPayload } from "../../types/ai-admin";
import type { useCreateKey, useUpdateKey } from "../../hooks/useKeyMutations";
import { ProviderModelPicker } from "./ProviderModelPicker";

export { KeyDetailDrawer, DeleteConfirmDialog, TestResultDialog } from "./SuperAdminAIKeyDrawer";

export function AddKeyDialog({ providers, onClose, onCreated, createKeyMutation }: {
  providers: AiProvider[];
  onClose: () => void;
  onCreated: () => void;
  createKeyMutation: ReturnType<typeof useCreateKey>;
}) {
  const [provider, setProvider] = useState("");
  const [name, setName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [showKey, setShowKey] = useState(false);
  const [keyType, setKeyType] = useState("CENTRAL");
  const [companyId, setCompanyId] = useState("");
  const [maxRequests, setMaxRequests] = useState("1500");
  const [priority, setPriority] = useState("1");
  const [initialBalance, setInitialBalance] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiTestResult | null>(null);

  const activeProvider = useMemo(
    () => providers.find((p) => p.name === provider),
    [providers, provider],
  );

  function handleProviderChange(nextProvider: string) {
    setProvider(nextProvider);
    setTestResult(null);
    const meta = providers.find((p) => p.name === nextProvider);
    setBaseUrl(meta?.base_url || "");
    if (meta?.default_model) {
      setSelectedModels([meta.default_model]);
    } else if (nextProvider === "OPENROUTER") {
      setSelectedModels(["openrouter/auto"]);
    } else {
      setSelectedModels([]);
    }
  }

  async function handleTestConnection() {
    if (!provider || !apiKey.trim()) {
      tToast.error("SuperAdminAIKeyManager.msg_a104");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await aiAdminService.testKey(provider, apiKey.trim(), {
        model: selectedModels[0] || activeProvider?.default_model || undefined,
        base_url: baseUrl.trim() || undefined,
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({ success: false, error: err?.message || "فشل اختبار الاتصال" });
    } finally {
      setTesting(false);
    }
  }

  function handleSave(e?: React.FormEvent) {
    e?.preventDefault();
    if (!provider || !name.trim() || !apiKey.trim()) {
      tToast.error("SuperAdminAIKeyManager.msg_a104");
      return;
    }
    if (keyType === "COMPANY" && !companyId.trim()) {
      tToast.error("SuperAdminAIKeyManager.msg_a104");
      return;
    }
    createKeyMutation.mutate(
      {
        provider,
        name: name.trim(),
        api_key: apiKey.trim(),
        base_url: baseUrl.trim() || undefined,
        models: selectedModels.length > 0 ? selectedModels : undefined,
        key_type: keyType,
        company_id: keyType === "COMPANY" ? companyId.trim() : undefined,
        max_requests_per_day: parseInt(maxRequests, 10) || 1500,
        priority: parseInt(priority, 10) || 1,
        initial_balance_usd: initialBalance.trim() !== "" ? parseFloat(initialBalance) : undefined,
      } as CreateAiKeyPayload,
      { onSuccess: onCreated },
    );
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-5 py-4 border-b border-border/60 shrink-0">
          <DialogTitle className="text-base font-semibold">إضافة مفتاح API جديد</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSave} autoComplete="off" className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">المزوّد</label>
                <Select value={provider} onValueChange={handleProviderChange}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="اختر المزوّد" />
                  </SelectTrigger>
                  <SelectContent>
                    {providers.map((p) => (
                      <SelectItem key={p.name} value={p.name} className="text-xs">
                        <span className="flex items-center gap-2">
                          <span>{p.display_name || p.name}</span>
                          <span className="font-mono text-[10px] text-muted-foreground">{p.name}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">اسم المفتاح</label>
                <Input
                  name="ai-key-display-name"
                  autoComplete="off"
                  data-lpignore="true"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: OpenCode Production"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-foreground">مفتاح API</label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleTestConnection()}
                  disabled={testing || !provider || !apiKey.trim()}
                  className="h-6 px-2 text-[11px] gap-1 text-primary"
                >
                  {testing ? <Loader2 className="size-3 animate-spin" /> : <FlaskConical className="size-3" />}
                  اختبار الاتصال
                </Button>
              </div>
              <div className="relative" dir="ltr">
                <Input
                  name="ai-provider-secret-key"
                  type={showKey ? "text" : "password"}
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-..."
                  className="h-9 text-xs font-mono pe-9"
                />
                <button
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowKey(!showKey)}
                  type="button"
                  aria-label={showKey ? "إخفاء المفتاح" : "إظهار المفتاح"}
                >
                  {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              </div>

              {testResult && (
                <div
                  className={`mt-2 px-2.5 py-2 rounded-md border text-[11px] flex items-center justify-between gap-2 ${
                    testResult.success || testResult.ok
                      ? "bg-emerald-500/10 border-success/25 text-success"
                      : "bg-destructive/10 border-destructive/25 text-destructive"
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {testResult.success || testResult.ok ? <Check className="size-3.5 shrink-0" /> : <X className="size-3.5 shrink-0" />}
                    <span className="truncate">
                      {testResult.success || testResult.ok
                        ? `الاتصال ناجح (${testResult.model || ""})`
                        : testResult.error || "فشل الاتصال"}
                    </span>
                  </div>
                  {testResult.latency_ms != null && (
                    <span className="font-mono tabular-nums shrink-0">{Math.round(testResult.latency_ms)}ms</span>
                  )}
                </div>
              )}
            </div>

            {provider && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                  <label className="text-xs font-medium text-foreground">رابط الخدمة (Base URL)</label>
                  <div className="flex items-center gap-1.5">
                    {provider === "OPENCODE" && (
                      <>
                        <button
                          type="button"
                          onClick={() => setBaseUrl("https://opencode.ai/inference/go/openai/v1")}
                          className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
                            baseUrl.includes("/go/") ? "bg-primary text-primary-foreground border-primary" : "border-border/70 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          OpenCode Go (اشتراك)
                        </button>
                        <button
                          type="button"
                          onClick={() => setBaseUrl("https://opencode.ai/inference/openai/v1")}
                          className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
                            !baseUrl.includes("/go/") ? "bg-primary text-primary-foreground border-primary" : "border-border/70 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Console (رصيد)
                        </button>
                      </>
                    )}
                    {activeProvider?.base_url && baseUrl !== activeProvider.base_url && provider !== "OPENCODE" && (
                      <button
                        type="button"
                        onClick={() => setBaseUrl(activeProvider.base_url)}
                        className="text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                      >
                        <RotateCcw className="size-3" />
                        الافتراضي
                      </button>
                    )}
                  </div>
                </div>
                <Input
                  name="ai-provider-base-url"
                  autoComplete="off"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder={activeProvider?.base_url || "https://..."}
                  dir="ltr"
                  className="h-8 text-xs font-mono"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">النوع</label>
                <Select value={keyType} onValueChange={setKeyType}>
                  <SelectTrigger className="h-8 w-full text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CENTRAL" className="text-xs">مركزي</SelectItem>
                    <SelectItem value="COMPANY" className="text-xs">شركة</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">حد الطلبات / اليوم</label>
                <Input type="number" value={maxRequests} onChange={(e) => setMaxRequests(e.target.value)} min={1} className="h-8 text-xs font-mono tabular-nums" dir="ltr" />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">الأولوية</label>
                <Input type="number" value={priority} onChange={(e) => setPriority(e.target.value)} min={1} className="h-8 text-xs font-mono tabular-nums" dir="ltr" />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">الرصيد ($)</label>
                <Input type="number" step="0.01" min={0} value={initialBalance} onChange={(e) => setInitialBalance(e.target.value)} placeholder="اختياري" className="h-8 text-xs font-mono tabular-nums" dir="ltr" />
              </div>
            </div>

            {keyType === "COMPANY" && (
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">معرّف الشركة (Company ID)</label>
                <Input value={companyId} onChange={(e) => setCompanyId(e.target.value)} placeholder="cm..." dir="ltr" autoComplete="off" className="h-8 text-xs font-mono" />
              </div>
            )}

            <div className="pt-1 border-t border-border/60">
              <ProviderModelPicker
                provider={provider}
                apiKey={apiKey}
                baseUrl={baseUrl}
                defaultModel={activeProvider?.default_model}
                selectedModels={selectedModels}
                onChange={setSelectedModels}
              />
            </div>
          </div>

          <DialogFooter className="gap-2 px-5 py-3 border-t border-border/60 bg-muted/15 shrink-0">
            <Button type="button" variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">إلغاء</Button>
            <Button type="submit" size="sm" disabled={createKeyMutation.isPending} className="h-8 text-xs bg-primary text-primary-foreground">
              {createKeyMutation.isPending ? "جارٍ الإنشاء..." : "إنشاء المفتاح"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditKeyDialog({ target, providers = [], onClose, onUpdated, updateKeyMutation }: {
  target: AiKey;
  providers?: AiProvider[];
  onClose: () => void;
  onUpdated: () => void;
  updateKeyMutation: ReturnType<typeof useUpdateKey>;
}) {
  const [name, setName] = useState(target.name);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(target.base_url || "");
  const [showKey, setShowKey] = useState(false);
  const [keyType, setKeyType] = useState(target.key_type);
  const [companyId, setCompanyId] = useState(target.company_id || "");
  const [maxRequests, setMaxRequests] = useState(String(target.max_requests_per_day || 1500));
  const [priority, setPriority] = useState(String(target.priority || 1));
  const [initialBalance, setInitialBalance] = useState(
    target.usage_summary?.initial_balance_usd != null ? String(target.usage_summary.initial_balance_usd) : "",
  );
  const [resetCost, setResetCost] = useState(false);
  const [selectedModels, setSelectedModels] = useState<string[]>(
    () => (target.models || []).map((m) => m.model_name),
  );

  const activeProvider = useMemo(
    () => providers.find((p) => p.name === target.provider),
    [providers, target.provider],
  );

  function handleSave(e?: React.FormEvent) {
    e?.preventDefault();
    if (!name.trim()) {
      tToast.error("SuperAdminAIKeyManager.msg_b4d5");
      return;
    }
    const payload: AiKeyUpdatePayload = {
      name: name.trim(),
      base_url: baseUrl.trim() || undefined,
      key_type: keyType,
      company_id: keyType === "COMPANY" ? companyId.trim() || undefined : undefined,
      max_requests_per_day: parseInt(maxRequests, 10) || 1500,
      priority: parseInt(priority, 10) || 1,
      models: selectedModels,
      initial_balance_usd: initialBalance.trim() !== "" ? parseFloat(initialBalance) : undefined,
      reset_usage_cost: resetCost || undefined,
    };
    if (apiKey.trim()) payload.api_key = apiKey.trim();
    updateKeyMutation.mutate({ id: target.id, payload }, { onSuccess: onUpdated });
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-5 py-4 border-b border-border/60 shrink-0">
          <DialogTitle className="text-base font-semibold flex items-center gap-2">
            <span>تعديل المفتاح — {target.name}</span>
            <Badge variant="outline" className="text-[11px] font-mono">{target.provider}</Badge>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSave} autoComplete="off" className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 text-xs">
            <div>
              <label className="text-xs font-medium text-foreground mb-1.5 block">الاسم</label>
              <Input name="ai-key-edit-name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} className="h-9 text-xs" />
            </div>

            <div>
              <label className="text-xs font-medium text-foreground mb-1.5 block">مفتاح API جديد (اختياري)</label>
              <div className="relative" dir="ltr">
                <Input
                  name="ai-key-edit-secret"
                  type={showKey ? "text" : "password"}
                  autoComplete="new-password"
                  data-lpignore="true"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={target.api_key_masked || "أدخل مفتاح جديد"}
                  className="h-9 text-xs font-mono pe-9"
                />
                <button
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowKey(!showKey)}
                  type="button"
                >
                  {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                <label className="text-xs font-medium text-foreground">رابط الخدمة (Base URL)</label>
                {target.provider === "OPENCODE" && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBaseUrl("https://opencode.ai/inference/go/openai/v1")}
                      className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
                        baseUrl.includes("/go/") ? "bg-primary text-primary-foreground border-primary" : "border-border/70 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      OpenCode Go (اشتراك)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBaseUrl("https://opencode.ai/inference/openai/v1")}
                      className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
                        !baseUrl.includes("/go/") ? "bg-primary text-primary-foreground border-primary" : "border-border/70 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Console (رصيد)
                    </button>
                  </div>
                )}
              </div>
              <Input autoComplete="off" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={activeProvider?.base_url || "https://..."} dir="ltr" className="h-8 text-xs font-mono" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">النوع</label>
                <Select value={keyType} onValueChange={setKeyType}>
                  <SelectTrigger className="h-8 w-full text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CENTRAL" className="text-xs">مركزي</SelectItem>
                    <SelectItem value="COMPANY" className="text-xs">شركة</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">حد الطلبات / اليوم</label>
                <Input type="number" value={maxRequests} onChange={(e) => setMaxRequests(e.target.value)} min={1} className="h-8 text-xs font-mono tabular-nums" dir="ltr" />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">الأولوية</label>
                <Input type="number" value={priority} onChange={(e) => setPriority(e.target.value)} min={1} className="h-8 text-xs font-mono tabular-nums" dir="ltr" />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">الرصيد ($)</label>
                <Input type="number" step="0.01" min={0} value={initialBalance} onChange={(e) => setInitialBalance(e.target.value)} placeholder="اختياري" className="h-8 text-xs font-mono tabular-nums" dir="ltr" />
              </div>
            </div>

            {keyType === "COMPANY" && (
              <div>
                <label className="text-xs font-medium text-foreground mb-1.5 block">معرّف الشركة (Company ID)</label>
                <Input value={companyId} onChange={(e) => setCompanyId(e.target.value)} placeholder="cm..." dir="ltr" autoComplete="off" className="h-8 text-xs font-mono" />
              </div>
            )}

            <div className="pt-1 border-t border-border/60">
              {initialBalance.trim() !== "" && (
                <label className="flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer mb-2.5">
                  <input type="checkbox" checked={resetCost} onChange={(e) => setResetCost(e.target.checked)} className="size-3.5 rounded border-border" />
                  تصفير عداد المصروف التراكمي عند الحفظ (عند شحن رصيد جديد)
                </label>
              )}
              <ProviderModelPicker
                provider={target.provider}
                apiKey={apiKey || undefined}
                baseUrl={baseUrl || undefined}
                keyId={target.id}
                defaultModel={activeProvider?.default_model}
                selectedModels={selectedModels}
                onChange={setSelectedModels}
              />
            </div>
          </div>

          <DialogFooter className="gap-2 px-5 py-3 border-t border-border/60 bg-muted/15 shrink-0">
            <Button type="button" variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">إلغاء</Button>
            <Button type="submit" size="sm" disabled={updateKeyMutation.isPending} className="h-8 text-xs bg-primary text-primary-foreground">
              {updateKeyMutation.isPending ? "جارٍ الحفظ..." : "حفظ التغييرات"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
