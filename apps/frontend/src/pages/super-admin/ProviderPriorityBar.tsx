import React, { useMemo } from "react";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { ArrowRight, Star, Loader2, ShieldCheck } from "lucide-react";
import { useAiGlobalConfig } from "../../hooks/useAiAdminData";
import { useSetProviderPriority, useUpdateGlobalConfig } from "../../hooks/useKeyMutations";
import type { AiKey } from "../../types/ai-admin";

// Read by the ai-service when a conversation is re-evaluated; it falls back to the next one on failure.
const REVIEW_MODELS = ["deepseek-flash", "gemini-2.5-flash", "gpt-5.4-nano"];

interface ProviderPriorityBarProps {
  keys: AiKey[];
}

export function ProviderPriorityBar({ keys }: ProviderPriorityBarProps) {
  const { data: config } = useAiGlobalConfig();
  const setPriorityMutation = useSetProviderPriority();
  const updateConfig = useUpdateGlobalConfig();

  const activeProvidersWithKeys = useMemo(() => {
    const counts = new Map<string, number>();
    for (const k of keys) {
      if (!k.is_active) continue;
      counts.set(k.provider, (counts.get(k.provider) || 0) + 1);
    }
    return counts;
  }, [keys]);

  const orderedActiveProviders = useMemo(() => {
    const priority = Array.isArray(config?.provider_priority) ? config.provider_priority : [];
    const activeNames = Array.from(activeProvidersWithKeys.keys());
    const ordered: string[] = [];
    for (const p of priority) {
      if (activeProvidersWithKeys.has(p) && !ordered.includes(p)) ordered.push(p);
    }
    for (const p of activeNames) {
      if (!ordered.includes(p)) ordered.push(p);
    }
    return ordered;
  }, [config, activeProvidersWithKeys]);

  if (!config || orderedActiveProviders.length === 0) return null;

  const reviewModel = String(config.settings?.["reviewModel"] || "");
  const reviewModels = reviewModel && !REVIEW_MODELS.includes(reviewModel) ? [reviewModel, ...REVIEW_MODELS] : REVIEW_MODELS;

  function changeReviewModel(model: string) {
    const settings: Record<string, unknown> = { ...config?.settings };
    delete settings["reviewModel"];
    updateConfig.mutate({ settings: model ? { ...settings, reviewModel: model } : settings });
  }

  function makePrimary(providerName: string) {
    const existing = Array.isArray(config?.provider_priority) ? config.provider_priority : [];
    const rest = existing.filter((p) => p !== providerName);
    const missing = orderedActiveProviders.filter((p) => p !== providerName && !rest.includes(p));
    setPriorityMutation.mutate([providerName, ...rest, ...missing]);
  }

  return (
    <div className="p-2.5 rounded-lg border border-border/70 bg-card flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2 shrink-0">
        <ShieldCheck className="size-4 text-primary" />
        <span className="text-xs font-semibold text-foreground">ترتيب المزوّد الأساسي والبديل (Failover):</span>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap flex-1">
        {orderedActiveProviders.map((prov, idx) => {
          const isPrimary = idx === 0;
          const keyCount = activeProvidersWithKeys.get(prov) || 0;
          return (
            <React.Fragment key={prov}>
              {idx > 0 && <ArrowRight className="size-3 text-muted-foreground/60 rotate-180 shrink-0" />}
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs ${
                  isPrimary
                    ? "bg-primary/10 border-primary/40 text-foreground font-semibold"
                    : "bg-muted/30 border-border/60 text-muted-foreground"
                }`}
              >
                <span className="font-mono text-[11px]" dir="ltr">#{idx + 1} {prov}</span>
                <Badge variant="outline" className="h-4 px-1 text-[10px] font-mono tabular-nums">
                  {keyCount}
                </Badge>
                {isPrimary ? (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-primary">
                    <Star className="size-2.5 fill-primary" />
                    الأساسي
                  </span>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={setPriorityMutation.isPending}
                    onClick={() => makePrimary(prov)}
                    className="h-5 px-1.5 text-[10px] text-primary hover:bg-primary/10"
                  >
                    {setPriorityMutation.isPending ? <Loader2 className="size-2.5 animate-spin" /> : "اجعله الأساسي"}
                  </Button>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>

      <label className="flex items-center gap-2 text-xs">
        <span className="text-muted-foreground">موديل إعادة تقييم المحادثات</span>
        <select
          value={reviewModel}
          disabled={updateConfig.isPending}
          onChange={(e) => changeReviewModel(e.target.value)}
          className="h-7 rounded-md border border-border/70 bg-background px-2 text-xs"
        >
          <option value="">تلقائي</option>
          {reviewModels.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
