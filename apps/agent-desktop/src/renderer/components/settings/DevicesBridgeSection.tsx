import React, { useCallback, useEffect, useState } from 'react';
import { Globe, Laptop, PauseCircle, PlayCircle, RefreshCw, Star } from 'lucide-react';
import { toast } from 'sonner';
import type {
  BrowserNodesRoutingSummary,
  DesktopDeviceBridgeInfo,
  DesktopRoutingSummary,
  MultiDeviceMode,
  PairedBrowserNodeInfo,
} from '@shared/contract';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { AppState } from '@/hooks/useAppState';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

export const DevicesBridgeSection: React.FC<{ app: AppState }> = ({ app }) => {
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [currentDeviceId, setCurrentDeviceId] = useState('');
  const [currentDeviceName, setCurrentDeviceName] = useState('');
  const [bridges, setBridges] = useState<DesktopDeviceBridgeInfo[]>([]);
  const [desktopRouting, setDesktopRouting] = useState<DesktopRoutingSummary | null>(null);
  const [browserNodes, setBrowserNodes] = useState<PairedBrowserNodeInfo[]>([]);
  const [browserRouting, setBrowserRouting] = useState<BrowserNodesRoutingSummary | null>(null);

  const loadAll = useCallback(async () => {
    const devApi = bridge().devices;
    if (!devApi) return;
    setLoading(true);
    try {
      const [dRes, bRes] = await Promise.all([devApi.status(), devApi.listBrowserNodes()]);
      if (dRes.success) {
        setCurrentDeviceId(dRes.currentDeviceId);
        setCurrentDeviceName(dRes.currentDeviceName);
        setBridges(dRes.bridges);
        setDesktopRouting(dRes.routing);
      }
      if (bRes.success) {
        setBrowserNodes(bRes.nodes);
        setBrowserRouting(bRes.routing);
      }
    } catch {
      toast.error('تعذر تحميل حالة الأجهزة والمتصفحات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const desktopPolicy: MultiDeviceMode =
    desktopRouting?.multiDeviceMode || bridges[0]?.multiDeviceMode || 'multi';
  const browserPolicy: MultiDeviceMode =
    browserRouting?.multiDeviceMode || browserNodes[0]?.multiDeviceMode || 'multi';
  const currentBridge = bridges.find((b) => b.deviceId === currentDeviceId);
  const effectiveLocalRemote =
    currentBridge !== undefined
      ? currentBridge.remoteControlEnabled !== false && app.settings.remoteControlEnabled !== false
      : app.settings.remoteControlEnabled !== false;

  const handleLocalRemoteToggle = async (enabled: boolean) => {
    setBusyKey('local-remote');
    try {
      await app.updateSettings({ remoteControlEnabled: enabled });
      const devApi = bridge().devices;
      if (devApi && currentDeviceId) {
        await devApi.update(currentDeviceId, { remoteControlEnabled: enabled });
      }
      await loadAll();
    } catch {
      toast.error('تعذر تحديث حالة التحكم عن بُعد');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDesktopPolicy = async (mode: MultiDeviceMode) => {
    const devApi = bridge().devices;
    if (!devApi) return;
    setBusyKey('desktop-policy');
    try {
      const res = await devApi.setPolicy(mode, currentDeviceId || null);
      if (!res.success) {
        toast.error(res.error);
      } else {
        setBridges(res.bridges);
        setDesktopRouting(res.routing);
        toast.success(mode === 'exclusive' ? 'تم تفعيل وضع جهاز واحد نشط فقط' : 'تم تفعيل وضع تعدد الأجهزة');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateDesktopDevice = async (
    deviceId: string,
    patch: { isDefault?: boolean; remoteControlEnabled?: boolean },
  ) => {
    const devApi = bridge().devices;
    if (!devApi) return;
    setBusyKey(deviceId);
    try {
      const res = await devApi.update(deviceId, patch);
      if (!res.success) {
        toast.error(res.error);
      } else {
        setBridges(res.bridges);
        setDesktopRouting(res.routing);
        if (deviceId === currentDeviceId && typeof patch.remoteControlEnabled === 'boolean') {
          await app.updateSettings({ remoteControlEnabled: patch.remoteControlEnabled });
        }
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleBrowserPolicy = async (mode: MultiDeviceMode) => {
    const devApi = bridge().devices;
    if (!devApi) return;
    setBusyKey('browser-policy');
    try {
      const res = await devApi.setBrowserPolicy(mode, browserRouting?.sameDeviceNodeId || browserRouting?.defaultNodeId || null);
      if (!res.success) {
        toast.error(res.error);
      } else {
        setBrowserNodes(res.nodes);
        await loadAll();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateBrowserNode = async (
    nodeId: string,
    patch: { isDefault?: boolean; remoteControlEnabled?: boolean },
  ) => {
    const devApi = bridge().devices;
    if (!devApi) return;
    setBusyKey(nodeId);
    try {
      const res = await devApi.updateBrowserNode(nodeId, patch);
      if (!res.success) toast.error(res.error);
      await loadAll();
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header action */}
      <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="min-w-0">
          <div className="text-sm font-medium text-foreground">{currentDeviceName || 'هذا الجهاز'}</div>
          <div className="font-mono text-[11px] text-muted-foreground" dir="ltr">
            {currentDeviceId ? currentDeviceId.slice(0, 16) : '—'}
          </div>
        </div>
        <Button size="sm" variant="outline" className="h-8 text-[12.5px]" disabled={loading} onClick={() => void loadAll()}>
          <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          تحديث
        </Button>
      </div>

      {/* Local PC remote toggle */}
      <div className="flex items-center justify-between gap-4 border-b border-border/70 pb-4">
        <span className="text-sm text-foreground">السماح بالتحكم عن بُعد على هذا الجهاز</span>
        <Switch
          checked={effectiveLocalRemote}
          disabled={busyKey === 'local-remote'}
          onCheckedChange={(checked) => void handleLocalRemoteToggle(checked)}
          ariaLabel="السماح بالتحكم عن بُعد على هذا الجهاز"
        />
      </div>

      {/* 1. Agent Desktop Multi-PC Section */}
      <div className="space-y-3 border-b border-border/70 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Laptop className="size-4 text-petrol" />
            <span>أجهزة MaxP Agent Studio ({bridges.length})</span>
          </div>
          <div className="flex items-center gap-1.5">
            {(['multi', 'exclusive'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={busyKey === 'desktop-policy'}
                onClick={() => void handleDesktopPolicy(mode)}
                className={cn(
                  'rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer active:scale-[0.97]',
                  desktopPolicy === mode
                    ? 'border-petrol bg-petrol/10 text-petrol'
                    : 'border-border/70 bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {mode === 'multi' ? 'تعدد الأجهزة' : 'جهاز واحد نشط فقط'}
              </button>
            ))}
          </div>
        </div>

        {desktopRouting?.needsDisambiguation && (
          <div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[12px] text-foreground">
            أكثر من جهاز متصل بدون افتراضي — عيّن جهازاً افتراضياً أو اختر «جهاز واحد نشط فقط».
          </div>
        )}

        {bridges.length === 0 ? (
          <div className="rounded-lg border border-border/70 bg-card px-3 py-3 text-[12.5px] text-muted-foreground">
            لا توجد أجهزة متصلة حالياً.
          </div>
        ) : (
          <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
            {bridges.map((dev) => {
              const isCurrent = dev.deviceId === currentDeviceId;
              const remoteOn = dev.remoteControlEnabled !== false;
              return (
                <div key={dev.deviceId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={cn(
                        'size-2.5 shrink-0 rounded-full',
                        remoteOn ? 'bg-emerald-500' : 'bg-amber-400',
                      )}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                        <span className="truncate">{dev.deviceName || dev.deviceId.slice(0, 12)}</span>
                        {isCurrent && (
                          <span className="rounded bg-petrol/10 px-1.5 py-0.5 text-[10px] font-semibold text-petrol">
                            هذا الجهاز
                          </span>
                        )}
                        {dev.isDefault && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                            افتراضي ★
                          </span>
                        )}
                        {dev.isBusy && (
                          <span className="rounded bg-petrol/15 px-1.5 py-0.5 font-mono text-[10px] text-petrol">
                            BUSY
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground truncate" dir="ltr">
                        {remoteOn ? 'ONLINE • Remote ON' : 'STANDBY • محلي فقط'}
                        {dev.appVersion ? ` • v${dev.appVersion}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!dev.isDefault && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11.5px]"
                        disabled={busyKey === dev.deviceId}
                        onClick={() => void handleUpdateDesktopDevice(dev.deviceId, { isDefault: true })}
                      >
                        <Star className="size-3 text-amber-500" />
                        افتراضي
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11.5px]"
                      disabled={busyKey === dev.deviceId}
                      onClick={() => void handleUpdateDesktopDevice(dev.deviceId, { remoteControlEnabled: !remoteOn })}
                    >
                      {remoteOn ? <PauseCircle className="size-3.5" /> : <PlayCircle className="size-3.5" />}
                      {remoteOn ? 'إيقاف' : 'تفعيل'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Paired Chrome / Edge Browser Extension Nodes */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Globe className="size-4 text-petrol" />
            <span>إضافات المتصفح المربوطة ({browserNodes.length})</span>
          </div>
          {browserNodes.length > 0 && (
            <div className="flex items-center gap-1.5">
              {(['multi', 'exclusive'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={busyKey === 'browser-policy'}
                  onClick={() => void handleBrowserPolicy(mode)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer active:scale-[0.97]',
                    browserPolicy === mode
                      ? 'border-petrol bg-petrol/10 text-petrol'
                      : 'border-border/70 bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  {mode === 'multi' ? 'تعدد المتصفحات' : 'متصفح واحد نشط'}
                </button>
              ))}
            </div>
          )}
        </div>

        {browserNodes.length === 0 ? (
          <div className="rounded-lg border border-border/70 bg-card px-3 py-3 text-[12.5px] text-muted-foreground">
            لا توجد إضافات متصفح مربوطة بحسابك حالياً.
          </div>
        ) : (
          <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
            {browserNodes.map((node) => {
              const remoteOn = node.remoteControlEnabled !== false;
              const isSamePc =
                Boolean(currentDeviceName) &&
                Boolean(node.deviceName) &&
                node.deviceName!.toLowerCase() === currentDeviceName.toLowerCase();
              return (
                <div key={node.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={cn(
                        'size-2.5 shrink-0 rounded-full',
                        node.status === 'ONLINE'
                          ? remoteOn
                            ? 'bg-emerald-500'
                            : 'bg-amber-400'
                          : 'bg-muted-foreground/40',
                      )}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                        <span className="truncate">{node.label}</span>
                        {isSamePc && (
                          <span className="rounded bg-petrol/10 px-1.5 py-0.5 text-[10px] font-semibold text-petrol">
                            هذا الجهاز
                          </span>
                        )}
                        {node.isDefault && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                            افتراضي ★
                          </span>
                        )}
                        {node.isBusy && (
                          <span className="rounded bg-petrol/15 px-1.5 py-0.5 font-mono text-[10px] text-petrol">
                            BUSY
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground truncate" dir="ltr">
                        {node.browserType} • {node.status} • {remoteOn ? 'Remote ON' : 'Standby'}
                        {node.deviceName ? ` • ${node.deviceName}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!node.isDefault && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11.5px]"
                        disabled={busyKey === node.id}
                        onClick={() => void handleUpdateBrowserNode(node.id, { isDefault: true })}
                      >
                        <Star className="size-3 text-amber-500" />
                        افتراضي
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11.5px]"
                      disabled={busyKey === node.id}
                      onClick={() => void handleUpdateBrowserNode(node.id, { remoteControlEnabled: !remoteOn })}
                    >
                      {remoteOn ? <PauseCircle className="size-3.5" /> : <PlayCircle className="size-3.5" />}
                      {remoteOn ? 'إيقاف' : 'تفعيل'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
