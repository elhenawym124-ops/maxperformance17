import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowPathIcon,
  BoltIcon,
  LinkIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createConnector,
  deleteConnector,
  disconnectConnectorOAuth,
  getConnectorPresets,
  listConnectors,
  startConnectorOAuth,
  syncConnector,
  type McpConnectorPreset,
  type McpConnectorServer,
} from "./connectorsApi";

const STATUS_META: Record<McpConnectorServer["status"], { label_ar: string; badge: "default" | "secondary" | "destructive" | "outline" }> = {
  CONNECTED: { label_ar: "متصلة", badge: "default" },
  PENDING: { label_ar: "في الانتظار", badge: "secondary" },
  ERROR: { label_ar: "خطأ", badge: "destructive" },
  DISABLED: { label_ar: "معطلة", badge: "outline" },
};

const AUTH_LABEL: Record<McpConnectorServer["authType"], string> = {
  oauth: "OAuth",
  bearer: "Bearer",
  header: "Header",
  none: "بدون مصادقة",
};

type AddMode = "preset" | "custom";

interface AddDialogState {
  mode: AddMode;
  preset: McpConnectorPreset | null;
}

const ConnectorsTab: React.FC = () => {
  const [servers, setServers] = useState<McpConnectorServer[]>([]);
  const [presets, setPresets] = useState<McpConnectorPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addState, setAddState] = useState<AddDialogState>({ mode: "custom", preset: null });
  const [form, setForm] = useState({ name: "", url: "", authType: "bearer", token: "", headerName: "", clientId: "" });
  const [clientIdPrompt, setClientIdPrompt] = useState<{ serverId: string; clientId: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [serversRes, presetsRes] = await Promise.all([listConnectors(), getConnectorPresets()]);
      setServers(serversRes.servers || []);
      setPresets(presetsRes.presets || []);
    } catch (err) {
      setError((err as Error).message || "تعذر تحميل الموصلات");
    } finally {
      setLoading(false);
    }
  }, []);

  // OAuth provider redirects back with query params; detect them in this tab
  // or inside the popup instance, then clean the URL.
  useEffect(() => {
    const consumeCallback = () => {
      const search = window.location.search;
      if (!search.includes("mcp_oauth=")) return false;
      const params = new URLSearchParams(search);
      const result = params.get("mcp_oauth");
      const slug = params.get("connector");
      const errorCode = params.get("error_code");
      window.history.replaceState({}, "", window.location.pathname);
      if (result === "success") {
        toast.success(`تم ربط ${slug || "الموصّل"} بنجاح`);
      } else {
        toast.error(`فشل ربط OAuth${errorCode ? ` (${errorCode})` : ""}`);
      }
      void load();
      if ((window as unknown as { opener?: Window | null }).opener) {
        window.close();
      }
      return true;
    };
    consumeCallback();
    window.addEventListener("focus", consumeCallback);
    return () => window.removeEventListener("focus", consumeCallback);
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = (mode: AddMode, preset: McpConnectorPreset | null) => {
    setAddState({ mode, preset });
    setForm({
      name: preset ? preset.name_en : "",
      url: preset ? preset.defaultUrl : "",
      authType: preset ? preset.authType : "bearer",
      token: "",
      headerName: "",
      clientId: "",
    });
    setAddOpen(true);
  };

  const createAndMaybeSync = async (autoSync: boolean) => {
    const created = await createConnector({
      name: form.name,
      endpointUrl: form.url,
      authType: addState.mode === "preset" ? addState.preset?.authType || form.authType : form.authType,
      authHeaderName: form.authType === "header" ? form.headerName : null,
      authToken: form.token || null,
      oauthClientId: form.clientId || null,
      presetId: addState.preset?.id || null,
      autoSync,
    });
    return created.server;
  };

  const handleSaveBearer = async () => {
    setBusyId("add");
    try {
      await createAndMaybeSync(true);
      toast.success("تم إضافة الموصّل");
      setAddOpen(false);
      await load();
    } catch (err) {
      toast.error((err as Error).message || "فشل إضافة الموصّل");
    } finally {
      setBusyId(null);
    }
  };

  const openOAuthPopup = useCallback(async (serverId: string, clientId?: string) => {
    const popup = window.open("", "mcp-oauth", "width=600,height=800,scrollbars=yes,resizable=yes");
    try {
      const { authUrl } = await startConnectorOAuth(serverId, window.location.origin, clientId);
      if (popup) {
        popup.location.href = authUrl;
      } else {
        window.location.assign(authUrl);
      }
    } catch (err) {
      popup?.close();
      const e = err as Error & { code?: string };
      if (e.code === "OAUTH_REGISTRATION_REQUIRED" || e.message.includes("التسجيل الديناميكي")) {
        setClientIdPrompt({ serverId, clientId: "" });
        toast.info("المزوّد يحتاج Client ID مسجل مسبقاً — الصقه للمتابعة");
      } else {
        toast.error(e.message || "فشل بدء ربط OAuth");
      }
    }
  }, []);

  const handleConnectPresetOAuth = async () => {
    setBusyId("add");
    try {
      const server = await createAndMaybeSync(false);
      setAddOpen(false);
      await load();
      await openOAuthPopup(server.id, form.clientId || undefined);
    } catch (err) {
      toast.error((err as Error).message || "فشل إضافة الموصّل");
    } finally {
      setBusyId(null);
    }
  };

  const handleClientIdSubmit = async () => {
    if (!clientIdPrompt?.serverId) return;
    setBusyId(clientIdPrompt.serverId);
    try {
      await openOAuthPopup(clientIdPrompt.serverId, clientIdPrompt.clientId || undefined);
      setClientIdPrompt(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleSync = async (server: McpConnectorServer) => {
    setBusyId(server.id);
    try {
      const res = await syncConnector(server.id);
      toast.success(res.syncError ? `تمت المزامنة مع تحذير: ${res.syncError}` : `تمت المزامنة — ${res.server.toolCount} أداة`);
      await load();
    } catch (err) {
      toast.error((err as Error).message || "فشلت المزامنة");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (server: McpConnectorServer) => {
    if (!window.confirm(`حذف الموصّل "${server.name}" نهائياً؟`)) return;
    setBusyId(server.id);
    try {
      await deleteConnector(server.id);
      toast.success("تم حذف الموصّل");
      await load();
    } catch (err) {
      toast.error((err as Error).message || "فشل الحذف");
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnectOAuth = async (server: McpConnectorServer) => {
    setBusyId(server.id);
    try {
      await disconnectConnectorOAuth(server.id);
      toast.success("تم قطع ربط OAuth");
      await load();
    } catch (err) {
      toast.error((err as Error).message || "فشل قطع الربط");
    } finally {
      setBusyId(null);
    }
  };

  const isOauthMode = useMemo(
    () => addState.mode === "preset" && addState.preset?.oauthHint === true,
    [addState],
  );

  return (
    <div className="space-y-5" data-testid="connectors-tab">
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {/* Connected servers */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">الموصلات المتصلة</h2>
          <Button variant="outline" size="sm" onClick={() => openAdd("custom", null)}>
            <PlusIcon className="h-4 w-4" />
            <span className="ms-1">سيرفر مخصص</span>
          </Button>
        </div>

        {loading ? (
          <p className="py-6 text-sm text-muted-foreground">جارٍ التحميل…</p>
        ) : servers.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-6 text-center">
            <p className="text-sm text-muted-foreground">
              لا توجد موصلات بعد — اختر أحد القوالب الجاهزة بالأسفل أو أضف سيرفر MCP مخصص.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {servers.map((server) => {
              const status = STATUS_META[server.status] ?? STATUS_META.PENDING;
              return (
                <div key={server.id} className="rounded-lg border border-border p-4" data-testid={`connector-card-${server.slug}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{server.name}</p>
                      <code dir="ltr" className="mt-0.5 block truncate font-mono text-xs text-muted-foreground">
                        {server.endpointUrl}
                      </code>
                    </div>
                    <Badge variant={status.badge}>{status.label_ar}</Badge>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px]">{AUTH_LABEL[server.authType] || server.authType}</Badge>
                    <Badge variant="secondary" className="text-[10px]">{server.toolCount} أداة</Badge>
                    {server.lastSyncedAt && (
                      <span className="text-[10px] text-muted-foreground">
                        آخر مزامنة {new Date(server.lastSyncedAt).toLocaleDateString("ar-EG")}
                      </span>
                    )}
                  </div>

                  {server.status === "ERROR" && server.lastError && (
                    <p className="mt-2 line-clamp-2 text-xs text-destructive">{server.lastError}</p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Button variant="outline" size="sm" disabled={busyId === server.id} onClick={() => void handleSync(server)}>
                      <ArrowPathIcon className={`h-4 w-4 ${busyId === server.id ? "animate-spin" : ""}`} />
                      <span className="ms-1">مزامنة</span>
                    </Button>
                    <Button
                      variant={server.hasOAuth ? "outline" : "default"}
                      size="sm"
                      disabled={busyId === server.id}
                      onClick={() => void openOAuthPopup(server.id)}
                    >
                      <BoltIcon className="h-4 w-4" />
                      <span className="ms-1">{server.hasOAuth ? "تجديد OAuth" : "ربط OAuth"}</span>
                    </Button>
                    {server.hasOAuth && (
                      <Button variant="ghost" size="sm" disabled={busyId === server.id} onClick={() => void handleDisconnectOAuth(server)}>
                        قطع الربط
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      disabled={busyId === server.id}
                      onClick={() => void handleDelete(server)}
                    >
                      <TrashIcon className="h-4 w-4" />
                      <span className="ms-1">حذف</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Presets gallery */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">قوالب جاهزة</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => openAdd("preset", preset)}
              className="rounded-lg border border-border p-3 text-start transition-colors hover:bg-muted/50"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium text-foreground">{preset.name_ar}</p>
                {preset.oauthHint && <Badge variant="default" className="text-[10px]">OAuth</Badge>}
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{preset.description_ar}</p>
              <span className="mt-2 inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {preset.category}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Add / connect dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {addState.mode === "preset" ? `ربط ${addState.preset?.name_ar}` : "إضافة سيرفر MCP مخصص"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            {addState.mode === "preset" && addState.preset && (
              <p className="text-sm text-muted-foreground">{addState.preset.description_ar}</p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="connector-name">الاسم</Label>
              <Input
                id="connector-name"
                value={form.name}
                maxLength={80}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="مثال: Notion"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="connector-url">رابط سيرفر MCP</Label>
              <Input
                id="connector-url"
                dir="ltr"
                className="font-mono text-xs"
                value={form.url}
                onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                placeholder="https://mcp.example.com/mcp"
              />
            </div>

            {isOauthMode ? (
              <div className="space-y-1.5">
                <Label htmlFor="connector-client-id">Client ID (اختياري — يُسجل تلقائياً إن كان مدعوماً)</Label>
                <Input
                  id="connector-client-id"
                  dir="ltr"
                  className="font-mono text-xs"
                  value={form.clientId}
                  onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}
                />
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label>نوع المصادقة</Label>
                  <Select value={form.authType} onValueChange={(v) => setForm((f) => ({ ...f, authType: v }))}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bearer">Bearer Token</SelectItem>
                      <SelectItem value="header">Header مخصص</SelectItem>
                      <SelectItem value="none">بدون مصادقة</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {form.authType !== "none" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="connector-token">
                      {form.authType === "header" ? "قيمة الـ Header" : "الـ Token"}
                    </Label>
                    <Input
                      id="connector-token"
                      dir="ltr"
                      className="font-mono text-xs"
                      type="password"
                      value={form.token}
                      onChange={(e) => setForm((f) => ({ ...f, token: e.target.value }))}
                    />
                    {form.authType === "header" && (
                      <Input
                        dir="ltr"
                        className="font-mono text-xs"
                        value={form.headerName}
                        onChange={(e) => setForm((f) => ({ ...f, headerName: e.target.value }))}
                        placeholder="x-api-key"
                      />
                    )}
                    {addState.preset && (
                      <p className="text-xs text-muted-foreground">{addState.preset.tokenHint_ar}</p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>
              إلغاء
            </Button>
            {isOauthMode ? (
              <Button size="sm" disabled={busyId === "add" || !form.name || !form.url} onClick={() => void handleConnectPresetOAuth()}>
                <BoltIcon className="h-4 w-4" />
                <span className="ms-1">ربط عبر تسجيل الدخول</span>
              </Button>
            ) : (
              <Button size="sm" disabled={busyId === "add" || !form.name || !form.url} onClick={() => void handleSaveBearer()}>
                <LinkIcon className="h-4 w-4" />
                <span className="ms-1">إضافة ومزامنة</span>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manual client_id fallback (no dynamic registration) */}
      <Dialog open={clientIdPrompt !== null} onOpenChange={(open) => !open && setClientIdPrompt(null)}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>Client ID من المزوّد</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            هذا المزوّد لا يدعم التسجيل الديناميكي — أنشئ OAuth App لدى المزوّد بـ redirect URI:
          </p>
          <code dir="ltr" className="block rounded bg-muted p-2 font-mono text-xs break-all">
            {`${window.location.origin}/api/v1/connectors/mcp/oauth/callback`.replace(/^https?:\/\/[^/]+/, "https://<backend>")}
          </code>
          <Input
            dir="ltr"
            className="font-mono text-xs"
            value={clientIdPrompt?.clientId || ""}
            onChange={(e) => setClientIdPrompt((p) => (p ? { ...p, clientId: e.target.value } : p))}
            placeholder="client_id"
          />
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setClientIdPrompt(null)}>
              <XMarkIcon className="h-4 w-4" />
              <span className="ms-1">إلغاء</span>
            </Button>
            <Button size="sm" disabled={!clientIdPrompt?.clientId || busyId !== null} onClick={() => void handleClientIdSubmit()}>
              متابعة الربط
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ConnectorsTab;
