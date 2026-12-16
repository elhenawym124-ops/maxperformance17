import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { Alert, AlertDescription } from "../../components/ui/alert";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import { Search, RefreshCw, Bot, CheckCircle2, AlertTriangle, ArrowRightLeft } from "lucide-react";
import { toast } from "sonner";
import { aiAdminService } from "../../services/aiAdminService";
import type { AgentRoutingEntry } from "../../types/ai-admin";

type ScopeFilter = "all" | "template" | "agent";

export function AgentRoutingPanel() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [providerFilter, setProviderFilter] = useState("ALL");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkModel, setBulkModel] = useState("");

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["ai-admin", "agent-routing"],
    queryFn: () => aiAdminService.getAgentRouting(),
    staleTime: 30_000,
  });

  const switchMutation = useMutation({
    mutationFn: (payload: { targets: { kind: "template" | "agent"; id: string }[]; model: string }) =>
      aiAdminService.updateAgentRouting(payload),
    onSuccess: (res) => {
      toast.success(`تم تحويل ${res.updated} وكيل إلى ${res.model}`);
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ["ai-admin", "agent-routing"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "فشل تحديث توجيه الوكلاء");
    },
  });

  const items = useMemo(() => data?.items || [], [data]);
  const availableModels = useMemo(() => data?.available_models || [], [data]);

  const providers = useMemo(() => {
    const s = new Set<string>();
    items.forEach((it) => { if (it.resolved_provider) s.add(it.resolved_provider); });
    return Array.from(s).sort();
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (scope !== "all" && it.kind !== scope) return false;
      if (providerFilter === "MISSING" && it.status !== "missing_key") return false;
      if (providerFilter !== "ALL" && providerFilter !== "MISSING" && it.resolved_provider !== providerFilter) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.configured_model.toLowerCase().includes(q) && !(it.resolved_key_name || "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, scope, providerFilter, search]);

  const rowKey = (it: AgentRoutingEntry) => `${it.kind}:${it.id}`;

  function toggleOne(it: AgentRoutingEntry) {
    const k = rowKey(it);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });
  }

  function toggleAll() {
    if (selected.size === filtered.length && filtered.length > 0) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map(rowKey)));
    }
  }

  function handleBulkSwitch() {
    if (!bulkModel || selected.size === 0) return;
    const targets = filtered
      .filter((it) => selected.has(rowKey(it)))
      .map((it) => ({ kind: it.kind, id: it.id }));
    if (targets.length === 0) return;
    switchMutation.mutate({ targets, model: bulkModel });
  }

  if (isLoading) {
    return <div className="flex items-center justify-center min-h-[240px]"><LoadingSpinner size="md" /></div>;
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="text-xs">تعذّر تحميل خريطة توجيه الوكلاء.</AlertDescription>
      </Alert>
    );
  }

  const okCount = items.filter((i) => i.status === "ok").length;
  const missingCount = items.length - okCount;

  return (
    <div className="space-y-3.5">
      {/* Toolbar */}
      <div className="p-2.5 rounded-lg border border-border/70 bg-card flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم الوكيل أو الموديل أو المفتاح..."
              className="ps-8 h-8 text-xs bg-muted/20 border-border/60"
            />
          </div>
          <div className="flex items-center gap-1">
            {([
              { id: "all", label: `الكل (${items.length})` },
              { id: "template", label: `قوالب (${items.filter((i) => i.kind === "template").length})` },
              { id: "agent", label: `وكلاء الشركات (${items.filter((i) => i.kind === "agent").length})` },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setScope(t.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  scope === t.id ? "bg-primary text-primary-foreground" : "bg-muted/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Select value={providerFilter} onValueChange={setProviderFilter}>
            <SelectTrigger className="w-[140px] h-8 text-xs bg-muted/20 border-border/60">
              <SelectValue placeholder="المزوّد" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">كل المزودين</SelectItem>
              {providers.map((p) => <SelectItem key={p} value={p} className="text-xs font-mono">{p}</SelectItem>)}
              {missingCount > 0 && <SelectItem value="MISSING" className="text-xs text-destructive">بدون مفتاح ({missingCount})</SelectItem>}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">
            <span className="font-mono tabular-nums">{okCount}/{items.length}</span> مرتبط
          </span>
          <Button size="sm" variant="outline" onClick={() => void refetch()} disabled={isFetching} className="h-8 px-2.5 text-xs gap-1">
            <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>
      </div>

      {/* Bulk switch bar */}
      {selected.size > 0 && (
        <div className="p-2.5 rounded-lg border border-primary/30 bg-primary/5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-foreground">
            تم تحديد <span className="font-mono tabular-nums font-bold">{selected.size}</span> وكيل
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <Select value={bulkModel} onValueChange={setBulkModel}>
              <SelectTrigger className="w-[240px] h-8 text-xs bg-background">
                <SelectValue placeholder="اختر الموديل والمزوّد الجديد..." />
              </SelectTrigger>
              <SelectContent>
                {availableModels.map((m) => (
                  <SelectItem key={`${m.provider}:${m.model_name}`} value={m.model_name} className="text-xs">
                    <span className="flex items-center gap-2">
                      <span className="font-mono" dir="ltr">{m.model_name}</span>
                      <span className="text-[10px] text-muted-foreground">({m.provider} · {m.key_name})</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={handleBulkSwitch} disabled={!bulkModel || switchMutation.isPending} className="h-8 text-xs gap-1">
              <ArrowRightLeft className="size-3.5" />
              {switchMutation.isPending ? "جارٍ التحويل..." : "تحويل المحددين"}
            </Button>
          </div>
        </div>
      )}

      {/* Routing table */}
      <div className="rounded-lg border border-border/70 bg-card overflow-x-auto">
        <Table>
          <TableHeader className="bg-muted/30">
            <TableRow className="border-b border-border/70 hover:bg-transparent">
              <TableHead className="w-9">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && selected.size === filtered.length}
                  onChange={toggleAll}
                  className="size-3.5 rounded border-border"
                />
              </TableHead>
              <TableHead className="text-xs text-muted-foreground">الوكيل</TableHead>
              <TableHead className="text-xs text-muted-foreground">الموديل المحدد</TableHead>
              <TableHead className="text-xs text-muted-foreground">المزوّد الفعلي</TableHead>
              <TableHead className="text-xs text-muted-foreground">المفتاح الفعلي</TableHead>
              <TableHead className="text-xs text-muted-foreground">تحويل سريع</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-10 text-xs text-muted-foreground">
                  <Bot className="size-6 mx-auto mb-2 text-muted-foreground/40" />
                  لا توجد وكلاء مطابقة
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((it) => (
                <TableRow key={rowKey(it)} className="border-b border-border/50 text-xs">
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={selected.has(rowKey(it))}
                      onChange={() => toggleOne(it)}
                      className="size-3.5 rounded border-border"
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium text-foreground">{it.name}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {it.kind === "template" ? "قالب منصة" : "وكيل شركة"} · {it.role}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[220px]">
                    <span className="font-mono text-[11px] text-foreground block truncate" dir="ltr" title={it.configured_model}>
                      {it.configured_model}
                    </span>
                    {it.fallback_model && (
                      <div className="text-[10px] text-muted-foreground font-mono truncate" dir="ltr" title={it.fallback_model}>
                        ↳ {it.fallback_model}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {it.resolved_provider ? (
                      <Badge variant="outline" className="text-[10px] font-mono bg-success/10 text-success border-success/25 gap-1">
                        <CheckCircle2 className="size-3" />
                        {it.resolved_provider}
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="text-[10px] gap-1">
                        <AlertTriangle className="size-3" />
                        لا يوجد مفتاح
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-foreground">{it.resolved_key_name || "—"}</span>
                  </TableCell>
                  <TableCell>
                    <Select
                      value={it.configured_model}
                      onValueChange={(newModel) => {
                        if (newModel && newModel !== it.configured_model) {
                          switchMutation.mutate({ targets: [{ kind: it.kind, id: it.id }], model: newModel });
                        }
                      }}
                      disabled={switchMutation.isPending}
                    >
                      <SelectTrigger className="h-7 w-[200px] text-[11px] font-mono">
                        <span className="truncate block text-start" dir="ltr">{it.configured_model}</span>
                      </SelectTrigger>
                      <SelectContent>
                        {availableModels.map((m) => (
                          <SelectItem key={`${m.provider}:${m.model_name}`} value={m.model_name} className="text-xs">
                            <span className="flex items-center gap-1.5">
                              <span className="font-mono" dir="ltr">{m.model_name}</span>
                              <span className="text-[10px] text-muted-foreground">({m.provider})</span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
