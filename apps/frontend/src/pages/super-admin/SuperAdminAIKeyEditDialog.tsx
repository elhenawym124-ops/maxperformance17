import React, { useMemo, useState } from "react";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";
import { Eye, EyeOff } from "lucide-react";
import { tToast } from "../../utils/i18n-toast";
import type { AiKey, AiKeyUpdatePayload, AiProvider } from "../../types/ai-admin";
import type { useUpdateKey } from "../../hooks/useKeyMutations";
import { ProviderModelPicker } from "./ProviderModelPicker";

export function OpenCodeBaseUrlPresets({
  baseUrl,
  onSelect,
}: {
  baseUrl: string;
  onSelect: (url: string) => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={() => onSelect("https://opencode.ai/inference/go/openai/v1")}
        className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
          baseUrl.includes("/go/")
            ? "bg-primary text-primary-foreground border-primary"
            : "border-border/70 text-muted-foreground hover:text-foreground"
        }`}
      >
        OpenCode Go (اشتراك)
      </button>
      <button
        type="button"
        onClick={() => onSelect("https://opencode.ai/inference/openai/v1")}
        className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
          !baseUrl.includes("/go/")
            ? "bg-primary text-primary-foreground border-primary"
            : "border-border/70 text-muted-foreground hover:text-foreground"
        }`}
      >
        Console (رصيد)
      </button>
    </>
  );
}

export function EditKeyDialog({
  target,
  providers = [],
  onClose,
  onUpdated,
  updateKeyMutation,
}: {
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
  const [maxRequests, setMaxRequests] = useState(
    target.max_requests_per_day && target.max_requests_per_day > 0 ? String(target.max_requests_per_day) : "",
  );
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
    const parsedMaxRequests = parseInt(maxRequests, 10);
    const payload: AiKeyUpdatePayload = {
      name: name.trim(),
      base_url: baseUrl.trim() || undefined,
      key_type: keyType,
      company_id: keyType === "COMPANY" ? companyId.trim() || undefined : undefined,
      max_requests_per_day: Number.isFinite(parsedMaxRequests) && parsedMaxRequests > 0 ? parsedMaxRequests : 0,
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
                    <OpenCodeBaseUrlPresets baseUrl={baseUrl} onSelect={setBaseUrl} />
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
                <Input type="number" value={maxRequests} onChange={(e) => setMaxRequests(e.target.value)} min={0} placeholder="مفتوح (بلا حد)" className="h-8 text-xs font-mono tabular-nums" dir="ltr" />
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
