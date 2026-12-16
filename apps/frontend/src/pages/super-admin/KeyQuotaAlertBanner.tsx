import React, { useEffect, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { Button } from "../../components/ui/button";
import { aiAdminService } from "../../services/aiAdminService";
import type { KeyQuotaAlert } from "../../types/ai-admin";

export function KeyQuotaAlertBanner() {
  const [alerts, setAlerts] = useState<KeyQuotaAlert[]>([]);
  const [healthyOc, setHealthyOc] = useState<number | null>(null);

  useEffect(() => {
    if (typeof aiAdminService.getKeyAlerts !== "function") return;
    let active = true;
    aiAdminService
      .getKeyAlerts(false)
      .then((res) => {
        if (!active || !res) return;
        setAlerts(Array.isArray(res.items) ? res.items : []);
        setHealthyOc(typeof res.healthy_opencode_keys === "number" ? res.healthy_opencode_keys : null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleDismiss(id: string) {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    if (typeof aiAdminService.markKeyAlertRead === "function") {
      try {
        await aiAdminService.markKeyAlertRead(id);
      } catch {
        // ignore network errors on dismiss
      }
    }
  }

  if (alerts.length === 0) return null;

  return (
    <div className="space-y-2">
      {alerts.slice(0, 3).map((alert) => {
        const isHigh = alert.severity === "high";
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
                {healthyOc !== null && (
                  <p className="text-[10px] text-muted-foreground">
                    مفاتيح OpenCode السليمة الآن:{" "}
                    <span className="font-mono tabular-nums font-semibold text-foreground">{healthyOc}</span>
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
