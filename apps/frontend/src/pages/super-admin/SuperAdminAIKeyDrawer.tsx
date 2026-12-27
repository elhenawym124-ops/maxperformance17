import React, { useState } from "react";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Alert, AlertDescription } from "../../components/ui/alert";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "../../components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
} from "../../components/ui/alert-dialog";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import { Check, X, Zap, Loader2, Info, History } from "lucide-react";
import { aiAdminService } from "../../services/aiAdminService";
import type { AiKey, AiKeyLog } from "../../types/ai-admin";

type DrawerTab = "info" | "logs" | "models";

export function KeyDetailDrawer({ keyData, open, onClose }: { keyData: AiKey; open: boolean; onClose: () => void }) {
  const [logs, setLogs] = useState<AiKeyLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [tab, setTab] = useState<DrawerTab>("info");

  const usagePct = keyData.max_requests_per_day ? Math.round((keyData.current_usage / keyData.max_requests_per_day) * 100) : 0;
  const usageColor = usagePct >= 85 ? "text-destructive" : usagePct >= 60 ? "text-warning" : "text-success";
  const usageBarColor = usagePct >= 85 ? "bg-destructive" : usagePct >= 60 ? "bg-amber-500" : "bg-emerald-500";

  React.useEffect(() => {
    if (!open) return;
    setTab("info");
    setLogsLoading(true);
    aiAdminService.getKeyLogs({ key_id: keyData.id, limit: 30 })
      .then((res) => setLogs(Array.isArray(res) ? res : res.items ?? []))
      .catch(() => setLogs([]))
      .finally(() => setLogsLoading(false));
  }, [open, keyData.id]);

  const statusBadge = keyData.is_active
    ? "bg-emerald-500/10 text-success border border-success/20"
    : "bg-destructive/10 text-destructive border border-destructive/20";

  const modelsCount = keyData.models?.length ?? 0;

  const tabs: { id: DrawerTab; label: string; icon: React.ReactNode }[] = [
    { id: "info", label: "معلومات", icon: <Info className="size-3.5" /> },
    { id: "models", label: `الموديلات (${modelsCount})`, icon: <Zap className="size-3.5" /> },
    { id: "logs", label: "السجلات", icon: <History className="size-3.5" /> },
  ];

  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto p-0 text-xs">
        <div className="px-5 pt-6 pb-4 bg-muted/20 border-b border-border/60">
          <SheetHeader className="px-0">
            <SheetTitle className="flex items-center gap-2.5 text-base">
              <span className={`inline-flex size-2 rounded-full ${keyData.is_active ? "bg-emerald-500" : "bg-destructive"}`} />
              {keyData.name}
            </SheetTitle>
            <div className="flex items-center gap-2 mt-1.5 text-xs">
              <span className={`text-[11px] px-2 py-0.5 rounded font-medium ${statusBadge}`}>{keyData.is_active ? "نشط" : "غير نشط"}</span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-muted/60 font-mono">{keyData.provider}</span>
              <span className="text-[11px] text-muted-foreground">{keyData.key_type === "CENTRAL" ? "مركزي" : "شركة"}</span>
            </div>
          </SheetHeader>
        </div>

        <div className="flex items-center gap-1 px-5 pt-2 border-b border-border/50">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-lg transition-colors relative ${
                tab === t.id ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.icon}
              {t.label}
              {tab === t.id && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary rounded-full" />}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-3">
          {tab === "info" && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: "المزود", value: keyData.provider, mono: true },
                  { label: "النوع", value: keyData.key_type === "CENTRAL" ? "مركزي" : "شركة" },
                  { label: "الأولوية", value: String(keyData.priority ?? 1), mono: true },
                  { label: "المفتاح", value: keyData.api_key_masked || "—", mono: true },
                ].map((item) => (
                  <div key={item.label} className="p-2.5 rounded-lg bg-muted/20 border border-border/50">
                    <span className="text-[11px] text-muted-foreground block">{item.label}</span>
                    <p className={`text-xs font-semibold mt-0.5 truncate ${item.mono ? "font-mono tabular-nums" : ""}`} dir={item.mono ? "ltr" : undefined}>
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              {keyData.base_url && (
                <div className="p-2.5 rounded-lg bg-muted/20 border border-border/50">
                  <span className="text-[11px] text-muted-foreground block">رابط الخدمة (Base URL)</span>
                  <p className="text-xs font-mono mt-0.5 break-all text-foreground" dir="ltr">{keyData.base_url}</p>
                </div>
              )}

              <div className="p-2.5 rounded-lg bg-muted/20 border border-border/50">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] text-muted-foreground">الاستخدام اليومي</span>
                  {keyData.max_requests_per_day > 0 ? (
                    <span className={`text-xs font-bold font-mono tabular-nums ${usageColor}`}>{usagePct}%</span>
                  ) : (
                    <span className="text-[11px] font-medium text-success">مفتوح (بلا حد)</span>
                  )}
                </div>
                {keyData.max_requests_per_day > 0 ? (
                  <>
                    <div className="h-1.5 bg-muted rounded-full overflow-hidden" dir="ltr">
                      <div className={`h-full rounded-full transition-all duration-500 ${usageBarColor}`} style={{ width: `${Math.min(usagePct, 100)}%` }} />
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 font-mono tabular-nums" dir="ltr">
                      {keyData.current_usage} / {keyData.max_requests_per_day}
                    </p>
                  </>
                ) : (
                  <p className="text-[11px] text-muted-foreground mt-1 font-mono tabular-nums" dir="ltr">
                    {keyData.current_usage} / ∞
                  </p>
                )}
              </div>

              {keyData.usage_summary && (
                <div className="p-2.5 rounded-lg bg-muted/20 border border-border/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-foreground">التكلفة والاستهلاك الفعلي</span>
                    {keyData.usage_summary.billing_source && (
                      <Badge variant="outline" className="text-[10px] font-mono">{keyData.usage_summary.billing_source}</Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-muted-foreground block">
                        {keyData.usage_summary.billing_source === "go" ? "استهلاك باقة Go" : "المصروف التراكمي"}
                      </span>
                      <span className="text-xs font-bold font-mono tabular-nums" dir="ltr">
                        ${(keyData.usage_summary.billing_source === "go"
                          ? (keyData.usage_summary.total_allowance_usd || keyData.usage_summary.total_cost_usd)
                          : keyData.usage_summary.total_cost_usd
                        ).toFixed(6)}
                      </span>
                    </div>
                    {keyData.usage_summary.remaining_balance_usd != null ? (
                      <div>
                        <span className="text-[10px] text-muted-foreground block">الرصيد المتبقي (تقديري)</span>
                        <span className="text-xs font-bold font-mono tabular-nums text-success" dir="ltr">
                          ${keyData.usage_summary.remaining_balance_usd.toFixed(4)} / ${keyData.usage_summary.initial_balance_usd?.toFixed(2)}
                        </span>
                      </div>
                    ) : (
                      <div>
                        <span className="text-[10px] text-muted-foreground block">التوكنز</span>
                        <span className="text-xs font-semibold font-mono tabular-nums" dir="ltr">
                          {keyData.usage_summary.total_tokens.toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground font-mono tabular-nums pt-1 border-t border-border/40" dir="ltr">
                    <span>in: {keyData.usage_summary.input_tokens.toLocaleString()}</span>
                    <span>out: {keyData.usage_summary.output_tokens.toLocaleString()}</span>
                    <span>cache: {keyData.usage_summary.cached_tokens.toLocaleString()}</span>
                  </div>
                  {keyData.usage_summary.rate_limit_resets_at && (
                    <div className="p-2 rounded bg-warning/10 border border-warning/30 text-[11px] space-y-0.5">
                      <p className="font-semibold text-warning">
                        حد مؤقت ({keyData.usage_summary.rate_limit_window || "limit"}) — سيتم التفعيل تلقائياً
                      </p>
                      <p className="text-muted-foreground font-mono tabular-nums text-[10px]" dir="ltr">
                        Resets: {new Date(keyData.usage_summary.rate_limit_resets_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === "models" && (
            <div>
              {keyData.models && keyData.models.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {keyData.models.map((m) => (
                    <span
                      key={m.id}
                      dir="ltr"
                      className="text-xs font-mono px-2.5 py-1 rounded-md bg-muted/30 border border-border/60 text-foreground"
                    >
                      {m.model_name}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground text-center py-6">لا توجد موديلات مخصصة لهذا المفتاح</p>
              )}
            </div>
          )}

          {tab === "logs" && (
            <div>
              {logsLoading ? (
                <div className="flex items-center justify-center py-6"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>
              ) : logs.length === 0 ? (
                <div className="text-center py-6 text-muted-foreground text-xs">لا توجد سجلات سابقة</div>
              ) : (
                <div className="space-y-1.5">
                  {logs.map((log) => (
                    <div key={log.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-muted/20 border border-border/40 text-xs">
                      <span className={`size-1.5 rounded-full shrink-0 ${log.status === "ok" || log.status === "success" ? "bg-emerald-500" : "bg-destructive"}`} />
                      <span className="flex-1 truncate font-mono text-[11px]">{log.action}</span>
                      {log.latency_ms != null && <span className="text-muted-foreground shrink-0 font-mono tabular-nums">{log.latency_ms}ms</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function DeleteConfirmDialog({ target, onConfirm, onCancel, isLoading }: {
  target: AiKey; onConfirm: () => void; onCancel: () => void; isLoading: boolean;
}) {
  return (
    <AlertDialog open onOpenChange={(o) => { if (!o) onCancel(); }}>
      <AlertDialogContent className="text-xs">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-sm font-semibold">حذف المفتاح</AlertDialogTitle>
          <AlertDialogDescription className="text-xs text-muted-foreground">هل أنت متأكد من حذف {target.name}؟ لا يمكن التراجع عن هذا الإجراء.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel onClick={onCancel} className="h-8 text-xs">إلغاء</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className="h-8 text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={isLoading}>
            {isLoading ? "جارٍ الحذف..." : "تأكيد الحذف"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function TestResultDialog({ data, onClose, isLoading }: {
  data: { key: AiKey; result?: unknown; error?: string }; onClose: () => void; isLoading: boolean;
}) {
  const { key, result, error } = data;
  const r = result as Record<string, unknown> | undefined;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="text-xs max-w-sm">
        <DialogHeader><DialogTitle className="text-sm font-semibold">نتيجة الاختبار — {key.name}</DialogTitle></DialogHeader>
        {isLoading ? (
          <div className="flex items-center justify-center py-6"><LoadingSpinner size="sm" /></div>
        ) : error ? (
          <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              {r?.ok || r?.success || r?.status === "ok" ? (
                <Badge variant="default" className="bg-emerald-500/10 text-success border border-success/20"><Check className="size-3 ms-1" /> نجاح</Badge>
              ) : <Badge variant="destructive"><X className="size-3 ms-1" /> فشل</Badge>}
              {r?.latency_ms != null ? <span className="text-xs text-muted-foreground font-mono tabular-nums">{String(r.latency_ms)}ms</span> : null}
            </div>
            {r?.model ? <div className="text-xs"><span className="text-muted-foreground">النموذج: </span><span className="font-mono" dir="ltr">{String(r.model)}</span></div> : null}
            {r?.error ? (
              <Alert variant="destructive"><AlertDescription className="text-xs font-mono break-all" dir="ltr">{String(r.error)}</AlertDescription></Alert>
            ) : null}
            {r?.reply ? (
              <pre className="text-[11px] font-mono bg-muted/40 p-2.5 rounded border border-border/50 whitespace-pre-wrap max-h-32 overflow-auto" dir="auto">{String(r.reply)}</pre>
            ) : null}
          </div>
        )}
        <DialogFooter><Button size="sm" onClick={onClose} className="h-8 text-xs">إغلاق</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
