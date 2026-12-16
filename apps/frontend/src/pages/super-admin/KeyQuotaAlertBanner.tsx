import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { useAiKeyAlerts } from "../../hooks/useAiAdminData";
import { aiAdminService } from "../../services/aiAdminService";

export function KeyQuotaAlertBanner() {
  const queryClient = useQueryClient();
  const alertsQuery = typeof useAiKeyAlerts === "function" ? useAiKeyAlerts() : undefined;
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());

  const alerts = (alertsQuery?.data?.items || []).filter((a) => !dismissedIds.has(a.id));
  const healthyOc = alertsQuery?.data?.healthy_opencode_keys;

  async function handleDismiss(id: string) {
    setDismissedIds((prev) => new Set(prev).add(id));
    if (typeof aiAdminService.markKeyAlertRead === "function") {
      try {
        await aiAdminService.markKeyAlertRead(id);
        queryClient.invalidateQueries({ queryKey: ["ai-admin", "alerts"] });
      } catch {
        setDismissedIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        toast.error("تعذّر تحديث حالة التنبيه");
      }
    }
  }

  if (alerts.length === 0) return null;

  return (
    <div className="space-y-2">
      {alerts.slice(0, 3).map((alert) => {
        const isHigh = alert.severity === "high";
        const alertProvider = typeof alert.metadata?.provider === "string" ? alert.metadata.provider : null;
        const remaining =
          typeof alert.metadata?.remaining_healthy_keys === "number"
            ? alert.metadata.remaining_healthy_keys
            : alertProvider === "OPENCODE" && typeof healthyOc === "number"
              ? healthyOc
              : null;

        return (
          <div
            key={alert.id}
            className={`px-3.5 py-2.5 rounded-lg border flex items-start justify-between gap-3 text-xs ${
              isHigh
                ? "border-destructive/40 bg-destructive/5 text-destructive"
                : "border-warning/40 bg-warning/5 text-foreground"
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className={`size-4 shrink-0 mt-0.5 ${isHigh ? "text-destructive" : "text-warning"}`} />
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold text-foreground">{alert.title}</p>
                <p className="text-[11px] text-muted-foreground break-words">{alert.message}</p>
                {remaining !== null && alertProvider && (
                  <p className="text-[10px] text-muted-foreground">
                    المفاتيح السليمة المتبقية لـ <span className="font-mono">{alertProvider}</span>:{" "}
                    <span className="font-mono tabular-nums font-semibold text-foreground">{remaining}</span>
                  </p>
                )}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => void handleDismiss(alert.id)}
              className="h-7 px-2 text-[11px] shrink-0 gap-1"
            >
              <Check className="size-3" />
              تم
            </Button>
          </div>
        );
      })}
    </div>
  );
}
