import React, { useEffect, useMemo, useState } from "react";
import { Input } from "../../components/ui/input";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Search, RefreshCw, Plus, X, Loader2, Check, Sparkles, AlertTriangle } from "lucide-react";
import { aiAdminService } from "../../services/aiAdminService";
import type { ProviderModelCatalogItem } from "../../types/ai-admin";

type FilterMode = "compatible" | "free" | "all";

interface ProviderModelPickerProps {
  provider: string;
  apiKey?: string;
  baseUrl?: string;
  keyId?: string;
  defaultModel?: string | null;
  selectedModels: string[];
  onChange: (models: string[]) => void;
}

function formatContext(ctx?: number | null): string | null {
  if (!ctx || ctx <= 0) return null;
  if (ctx >= 1_000_000) return `${(ctx / 1_000_000).toFixed(ctx % 1_000_000 === 0 ? 0 : 1)}M`;
  if (ctx >= 1_000) return `${Math.round(ctx / 1_000)}K`;
  return String(ctx);
}

const API_LABELS: Record<string, string> = {
  messages: "Anthropic API",
  responses: "Responses API",
  interactions: "Gemini API",
  "chat-completions": "Chat API",
};

export function ProviderModelPicker({
  provider,
  apiKey,
  baseUrl,
  keyId,
  defaultModel,
  selectedModels,
  onChange,
}: ProviderModelPickerProps) {
  const [catalog, setCatalog] = useState<ProviderModelCatalogItem[]>([]);
  const [source, setSource] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("compatible");
  const [customModel, setCustomModel] = useState("");

  const hasIncompatible = useMemo(() => catalog.some((m) => !m.compatible), [catalog]);
  const hasFree = useMemo(() => catalog.some((m) => m.is_free), [catalog]);

  async function loadCatalog(forceRefresh = false) {
    if (!provider) {
      setCatalog([]);
      setSource("");
      return;
    }
    setLoading(true);
    try {
      const res = await aiAdminService.getProviderModels(provider, {
        api_key: apiKey?.trim() || undefined,
        base_url: baseUrl?.trim() || undefined,
        key_id: keyId,
        force_refresh: forceRefresh,
      });
      setCatalog(Array.isArray(res?.models) ? res.models : []);
      setSource(res?.source || "");
    } catch {
      setCatalog([]);
      setSource("error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSearch("");
    setFilterMode("compatible");
    void loadCatalog(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, keyId]);

  const selectedSet = useMemo(() => new Set(selectedModels), [selectedModels]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((m) => {
      if (filterMode === "compatible" && !m.compatible) return false;
      if (filterMode === "free" && !m.is_free) return false;
      if (q && !m.id.toLowerCase().includes(q) && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, search, filterMode]);

  function toggleModel(id: string) {
    if (selectedSet.has(id)) {
      onChange(selectedModels.filter((m) => m !== id));
    } else {
      onChange([...selectedModels, id]);
    }
  }

  function addCustom() {
    const entries = customModel
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!entries.length) return;
    const next = [...selectedModels];
    for (const entry of entries) {
      if (!next.includes(entry)) next.push(entry);
    }
    onChange(next);
    setCustomModel("");
  }

  function selectAllFree() {
    const freeIds = catalog.filter((m) => m.is_free && m.compatible).map((m) => m.id);
    if (!freeIds.length) return;
    const next = [...selectedModels];
    for (const id of freeIds) {
      if (!next.includes(id)) next.push(id);
    }
    onChange(next);
  }

  function selectDefault() {
    const target = defaultModel || catalog.find((m) => m.compatible)?.id;
    if (!target || selectedSet.has(target)) return;
    onChange([...selectedModels, target]);
  }

  const compatibleCount = useMemo(() => catalog.filter((m) => m.compatible).length, [catalog]);
  const freeCount = useMemo(() => catalog.filter((m) => m.is_free && m.compatible).length, [catalog]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-foreground">الموديلات المفعّلة</label>
          <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
            {selectedModels.length}
          </span>
          {source === "live" || source === "live_cache" ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-success border border-success/20 whitespace-nowrap">
              قائمة حية
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1 overflow-x-auto max-w-full">
          {defaultModel ? (
            <Button type="button" variant="ghost" size="sm" onClick={selectDefault} className="h-6 px-2 text-[11px]">
              الافتراضي
            </Button>
          ) : null}
          {freeCount > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={selectAllFree} className="h-6 px-2 text-[11px] gap-1 text-success">
              <Sparkles className="size-3" />
              المجانية ({freeCount})
            </Button>
          ) : null}
          {selectedModels.length > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange([])} className="h-6 px-2 text-[11px] text-muted-foreground hover:text-destructive">
              مسح
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadCatalog(true)}
            disabled={!provider || loading}
            className="h-6 px-2 text-[11px] gap-1"
            title="جلب أحدث الموديلات من المزوّد"
          >
            <RefreshCw className={`size-3 ${loading ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>
      </div>

      {/* Selected chips */}
      {selectedModels.length > 0 && (
        <div className="flex flex-wrap gap-1.5 p-2 rounded-md bg-muted/30 border border-border/60 max-h-24 overflow-y-auto">
          {selectedModels.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-card border border-border/70 text-[11px] font-mono text-foreground"
              dir="ltr"
            >
              {id}
              <button
                type="button"
                onClick={() => toggleModel(id)}
                className="text-muted-foreground hover:text-destructive transition-colors"
                aria-label={`Remove ${id}`}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Catalog browser */}
      {provider ? (
        <div className="rounded-lg border border-border/70 bg-card overflow-hidden">
          <div className="p-2 border-b border-border/60 bg-muted/20 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[150px]">
              <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث باسم الموديل..."
                autoComplete="off"
                className="h-7 ps-8 text-xs bg-background"
              />
            </div>
            {(hasIncompatible || hasFree) && (
              <div className="flex items-center gap-1 overflow-x-auto">
                {hasIncompatible && (
                  <button
                    type="button"
                    onClick={() => setFilterMode("compatible")}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      filterMode === "compatible"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    المتوافقة ({compatibleCount})
                  </button>
                )}
                {hasFree && (
                  <button
                    type="button"
                    onClick={() => setFilterMode("free")}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      filterMode === "free"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    مجاني ({catalog.filter((m) => m.is_free).length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    filterMode === "all"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  الكل ({catalog.length})
                </button>
              </div>
            )}
          </div>

          <div className="max-h-48 overflow-y-auto divide-y divide-border/40">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                <span>جارٍ جلب قائمة الموديلات...</span>
              </div>
            ) : filteredCatalog.length === 0 ? (
              <div className="text-center py-5 text-xs text-muted-foreground">
                لا توجد موديلات مطابقة — يمكنك إضافة الموديل يدوياً بالأسفل
              </div>
            ) : (
              filteredCatalog.map((m) => {
                const checked = selectedSet.has(m.id);
                const ctx = formatContext(m.context_length);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleModel(m.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-start transition-colors hover:bg-muted/30 ${
                      checked ? "bg-primary/5" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`size-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-border bg-background"
                        }`}
                      >
                        {checked && <Check className="size-3" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-xs font-medium text-foreground truncate" dir="ltr">
                            {m.id}
                          </span>
                          {m.is_free && (
                            <Badge variant="outline" className="h-4 px-1 text-[10px] bg-emerald-500/10 text-success border-success/25">
                              مجاني
                            </Badge>
                          )}
                          {!m.compatible && m.recommended_api && (
                            <Badge variant="outline" className="h-4 px-1 text-[10px] bg-amber-500/10 text-warning border-warning/30 gap-0.5">
                              <AlertTriangle className="size-2.5" />
                              {API_LABELS[m.recommended_api] || m.recommended_api}
                            </Badge>
                          )}
                        </div>
                        {m.name && m.name !== m.id && (
                          <p className="text-[11px] text-muted-foreground truncate">{m.name}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" dir="ltr">
                      {ctx && (
                        <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground">
                          {ctx}
                        </span>
                      )}
                      {m.supports_reasoning && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground">
                          Reason
                        </span>
                      )}
                      {m.supports_vision && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground">
                          Vision
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border/70 p-3 text-center text-xs text-muted-foreground">
          اختر المزوّد أولاً لعرض قائمة الموديلات المتاحة
        </div>
      )}

      {/* Manual add fallback */}
      <div className="flex items-center gap-1.5">
        <Input
          value={customModel}
          onChange={(e) => setCustomModel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder="إضافة موديل مخصص يدوياً (مثال: deepseek-v4.1-flash)"
          autoComplete="off"
          dir="auto"
          className="h-7 text-xs font-mono"
        />
        <Button type="button" variant="outline" size="sm" onClick={addCustom} disabled={!customModel.trim()} className="h-7 px-2.5 text-xs gap-1 shrink-0">
          <Plus className="size-3" />
          إضافة
        </Button>
      </div>
    </div>
  );
}
