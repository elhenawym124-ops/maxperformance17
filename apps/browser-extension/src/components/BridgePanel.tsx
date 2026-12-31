import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Globe,
  Laptop,
  Link2,
  OctagonAlert,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Unplug,
} from 'lucide-react';
import {
  BridgeRuntimeState,
  MultiDeviceMode,
  RemoteBrowserNode,
  TabContext,
} from '../types/extension';
import {
  listRemoteBrowserNodes,
  pairCurrentBrowser,
  revokeRemoteBrowserNode,
  updateBrowserMultiDevicePolicy,
  updateRemoteBrowserNode,
} from '../services/api';
import { bridgeRuntime } from '../services/chrome';
import { extractDomainForAllowlist } from '../background/allowlist';

interface BridgePanelProps {
  activeTab: TabContext | null;
  bridgeState: BridgeRuntimeState;
  onBridgeStateChange: (state: BridgeRuntimeState) => void;
}

function detectBrowserAndOs(): { browserType: string; suggestedLabel: string } {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let browserType = 'chrome';
  let browserLabel = 'Chrome';
  if (/Edg\//i.test(ua)) {
    browserType = 'edge';
    browserLabel = 'Edge';
  } else if (/OPR\//i.test(ua)) {
    browserType = 'opera';
    browserLabel = 'Opera';
  } else if (/Firefox\//i.test(ua)) {
    browserType = 'firefox';
    browserLabel = 'Firefox';
  } else if ((navigator as any)?.brave) {
    browserType = 'brave';
    browserLabel = 'Brave';
  }

  let osLabel = 'Desktop';
  if (/Windows/i.test(ua)) osLabel = 'Windows';
  else if (/Macintosh|Mac OS/i.test(ua)) osLabel = 'Mac';
  else if (/Linux/i.test(ua)) osLabel = 'Linux';

  return { browserType, suggestedLabel: `${browserLabel} — ${osLabel}` };
}

export const BridgePanel: React.FC<BridgePanelProps> = ({
  activeTab,
  bridgeState,
  onBridgeStateChange,
}) => {
  const detected = detectBrowserAndOs();
  const [label, setLabel] = useState(detected.suggestedLabel);
  const [deviceName, setDeviceName] = useState('');
  const [browserType, setBrowserType] = useState(detected.browserType);
  const [pairMode, setPairMode] = useState<MultiDeviceMode>('multi');
  const [pairRemoteEnabled, setPairRemoteEnabled] = useState(true);
  const [newDomain, setNewDomain] = useState('');
  const [remoteNodes, setRemoteNodes] = useState<RemoteBrowserNode[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRemoteNodes = async () => {
    try {
      const nodes = await listRemoteBrowserNodes();
      setRemoteNodes(nodes);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تحميل المتصفحات المربوطة');
    }
  };

  useEffect(() => {
    void loadRemoteNodes();
  }, [
    bridgeState.connected,
    bridgeState.pairedNode?.nodeId,
    bridgeState.pairedNode?.remoteControlEnabled,
    bridgeState.pairedNode?.multiDeviceMode,
    bridgeState.pairedNode?.isDefault,
  ]);

  const currentNodeFromServer = remoteNodes.find((n) => n.id === bridgeState.pairedNode?.nodeId);
  const activePolicy: MultiDeviceMode =
    currentNodeFromServer?.multiDeviceMode ||
    bridgeState.pairedNode?.multiDeviceMode ||
    remoteNodes[0]?.multiDeviceMode ||
    pairMode;

  const isCurrentRemoteEnabled =
    currentNodeFromServer !== undefined
      ? currentNodeFromServer.remoteControlEnabled !== false
      : bridgeState.pairedNode?.remoteControlEnabled !== false;

  const isCurrentDefault =
    currentNodeFromServer !== undefined
      ? Boolean(currentNodeFromServer.isDefault)
      : Boolean(bridgeState.pairedNode?.isDefault);

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const initialDomains = ['maxp.online'];
      const currentDomain = activeTab?.url ? extractDomainForAllowlist(activeTab.url) : null;
      if (currentDomain && !initialDomains.includes(currentDomain)) {
        initialDomains.push(currentDomain);
      }
      const paired = await pairCurrentBrowser({
        label: label.trim() || detected.suggestedLabel,
        deviceName: deviceName.trim() || undefined,
        browserType,
        allowedDomains: initialDomains,
        multiDeviceMode: pairMode,
        remoteControlEnabled: pairRemoteEnabled,
      });
      const nextState = await bridgeRuntime.connect(paired);
      onBridgeStateChange(nextState);
      await loadRemoteNodes();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'فشل ربط المتصفح');
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchPolicy = async (mode: MultiDeviceMode) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await updateBrowserMultiDevicePolicy(mode, bridgeState.pairedNode?.nodeId || null);
      setPairMode(res.multiDeviceMode);
      setRemoteNodes(res.nodes);
      const nextState = await bridgeRuntime.getState();
      onBridgeStateChange(nextState);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'تعذر تحديث سياسة الأجهزة');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRemoteControl = async (nodeId: string, nextEnabled: boolean) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await updateRemoteBrowserNode(nodeId, { remoteControlEnabled: nextEnabled });
      await loadRemoteNodes();
      const nextState = await bridgeRuntime.getState();
      onBridgeStateChange(nextState);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'تعذر تحديث حالة التحكم عن بُعد');
    } finally {
      setBusy(false);
    }
  };

  const handleSetDefault = async (nodeId: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await updateRemoteBrowserNode(nodeId, { isDefault: true });
      await loadRemoteNodes();
      const nextState = await bridgeRuntime.getState();
      onBridgeStateChange(nextState);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'تعذر تعيين المتصفح الافتراضي');
    } finally {
      setBusy(false);
    }
  };

  const handleAddDomain = async (domainRaw: string) => {
    const paired = bridgeState.pairedNode;
    if (!paired) return;
    const clean = domainRaw.trim().toLowerCase();
    if (!clean) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await bridgeRuntime.requestHostPermission(clean);
      const merged = Array.from(new Set([...(paired.allowedDomains || []), clean]));
      const updated = await updateRemoteBrowserNode(paired.nodeId, { allowedDomains: merged });
      const nextState = await bridgeRuntime.updateAllowlist(updated.allowedDomains);
      onBridgeStateChange(nextState);
      setNewDomain('');
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'تعذر إضافة النطاق');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveDomain = async (domain: string) => {
    const paired = bridgeState.pairedNode;
    if (!paired) return;
    setBusy(true);
    try {
      const filtered = (paired.allowedDomains || []).filter((d) => d !== domain);
      const updated = await updateRemoteBrowserNode(paired.nodeId, { allowedDomains: filtered });
      const nextState = await bridgeRuntime.updateAllowlist(updated.allowedDomains);
      onBridgeStateChange(nextState);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر إزالة النطاق');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeNode = async (nodeId: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await revokeRemoteBrowserNode(nodeId);
      if (bridgeState.pairedNode?.nodeId === nodeId) {
        const nextState = await bridgeRuntime.disconnect(true);
        onBridgeStateChange(nextState);
      }
      await loadRemoteNodes();
    } catch (err: any) {
      setErrorMsg(err?.message || 'فشل فصل المتصفح');
    } finally {
      setBusy(false);
    }
  };

  const handleReconnectHere = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const nextState = await bridgeRuntime.connect(null, true);
      onBridgeStateChange(nextState);
      await loadRemoteNodes();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleKillSwitch = async () => {
    const nextState = await bridgeRuntime.setKillSwitch(!bridgeState.killSwitchActive);
    onBridgeStateChange(nextState);
  };

  const currentTabDomain = activeTab?.url ? extractDomainForAllowlist(activeTab.url) : null;
  const isCurrentDomainAllowed = Boolean(
    currentTabDomain && bridgeState.pairedNode?.allowedDomains?.includes(currentTabDomain)
  );

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
      {errorMsg && (
        <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[11px]">
          {errorMsg}
        </div>
      )}

      {bridgeState.sessionReplaced && (
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
          <div className="flex items-start gap-2 text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-[11px]">
              <div className="font-bold">تم نقل الاتصال لجهاز آخر بنفس الرمز</div>
              <div className="text-[10px] text-amber-200/80">
                لمنع تنفيذ الأوامر مرتين، تم إيقاف هذا الجهاز تلقائياً. استعد الاتصال هنا أو اربطه كجهاز مستقل.
              </div>
            </div>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleReconnectHere}
              className="flex-1 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-semibold text-[10px]"
            >
              استعادة الاتصال هنا
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => bridgeRuntime.disconnect(true).then(onBridgeStateChange)}
              className="flex-1 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 font-semibold text-[10px]"
            >
              ربط كجهاز مستقل
            </button>
          </div>
        </div>
      )}

      {/* Emergency Kill Switch */}
      <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#131317] border border-white/10">
        <div className="flex items-center gap-2">
          <OctagonAlert
            className={`w-4 h-4 ${bridgeState.killSwitchActive ? 'text-rose-400' : 'text-slate-400'}`}
          />
          <div>
            <div className="font-bold text-slate-100">إيقاف الطوارئ (Kill Switch)</div>
            <div className="text-[10px] text-slate-400">
              {bridgeState.killSwitchActive
                ? 'مفعّل — تم منع أي أمر من الوكيل فوراً'
                : 'يسمح بتنفيذ الأوامر المصرح بها فقط'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggleKillSwitch}
          data-testid="kill-switch-btn"
          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
            bridgeState.killSwitchActive
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
              : 'bg-rose-600 hover:bg-rose-500 text-white'
          }`}
        >
          {bridgeState.killSwitchActive ? 'استئناف' : 'إيقاف فوري'}
        </button>
      </div>

      {/* Multi-Device Policy Choice */}
      <div className="p-2.5 rounded-xl bg-[#131317] border border-white/10 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-100 flex items-center gap-1.5">
            <Laptop className="w-3.5 h-3.5 text-indigo-400" />
            وضع تعدد الأجهزة
          </span>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-slate-400">
            {activePolicy === 'exclusive' ? 'EXCLUSIVE' : 'MULTI'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => (remoteNodes.length > 0 ? void handleSwitchPolicy('multi') : setPairMode('multi'))}
            className={`px-2 py-1.5 rounded-lg border text-start transition-colors ${
              activePolicy === 'multi'
                ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-200'
                : 'bg-[#1a1a20] border-white/5 text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="font-bold text-[10px]">تعدد الأجهزة</div>
            <div className="text-[9px] opacity-75">الافتراضي + اختيار يدوي</div>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              remoteNodes.length > 0 ? void handleSwitchPolicy('exclusive') : setPairMode('exclusive')
            }
            className={`px-2 py-1.5 rounded-lg border text-start transition-colors ${
              activePolicy === 'exclusive'
                ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-200'
                : 'bg-[#1a1a20] border-white/5 text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="font-bold text-[10px]">جهاز واحد نشط</div>
            <div className="text-[9px] opacity-75">يوقف الباقي تلقائياً</div>
          </button>
        </div>
      </div>

      {/* Pairing or Connected Node Status */}
      {!bridgeState.pairedNode ? (
        <form
          onSubmit={handlePair}
          className="p-3 rounded-xl bg-[#131317] border border-indigo-500/20 space-y-2.5"
        >
          <div className="flex items-center gap-1.5 font-bold text-indigo-300">
            <Link2 className="w-4 h-4" />
            <span>ربط هذا المتصفح بحساب MaxP</span>
          </div>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="اسم المتصفح (مثلاً: جهاز المكتب — Chrome)"
            className="w-full bg-[#1a1a20] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500"
          />
          <input
            type="text"
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            placeholder="اسم الجهاز اختياري (لمطابقة Agent Studio)"
            className="w-full bg-[#1a1a20] border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-slate-100 outline-none focus:border-indigo-500"
          />
          <select
            value={browserType}
            onChange={(e) => setBrowserType(e.target.value)}
            className="w-full bg-[#1a1a20] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500"
          >
            <option value="chrome">Google Chrome</option>
            <option value="edge">Microsoft Edge</option>
            <option value="brave">Brave</option>
            <option value="firefox">Firefox</option>
            <option value="opera">Opera</option>
          </select>
          <label className="flex items-center gap-2 text-[10px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={pairRemoteEnabled}
              onChange={(e) => setPairRemoteEnabled(e.target.checked)}
              className="accent-indigo-500"
            />
            السماح بالتحكم عن بُعد من الأجهزة الأخرى
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold"
          >
            {busy ? 'جارٍ الربط…' : 'ربط المتصفح الآن'}
          </button>
        </form>
      ) : (
        <div className="p-3 rounded-xl bg-[#131317] border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  bridgeState.sessionReplaced
                    ? 'bg-rose-400'
                    : bridgeState.connected
                      ? isCurrentRemoteEnabled
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                      : 'bg-slate-500'
                }`}
              />
              <div className="min-w-0">
                <div className="font-bold text-slate-100 flex items-center gap-1.5 truncate">
                  <span className="truncate">{bridgeState.pairedNode.label}</span>
                  {isCurrentDefault && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 shrink-0">
                      افتراضي
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-mono text-slate-400 truncate">
                  {bridgeState.connected
                    ? isCurrentRemoteEnabled
                      ? 'ONLINE'
                      : 'STANDBY (محلي فقط)'
                    : 'OFFLINE'}{' '}
                  • {bridgeState.pairedNode.browserType}
                  {bridgeState.pairedNode.deviceName ? ` • ${bridgeState.pairedNode.deviceName}` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleRevokeNode(bridgeState.pairedNode!.nodeId)}
              className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10 shrink-0"
              title="فصل هذا المتصفح"
            >
              <Unplug className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleToggleRemoteControl(bridgeState.pairedNode!.nodeId, !isCurrentRemoteEnabled)}
              className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 border transition-colors ${
                isCurrentRemoteEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-amber-500/15 border-amber-500/30 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              {isCurrentRemoteEnabled ? (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  إيقاف التحكم عن بُعد
                </>
              ) : (
                <>
                  <PlayCircle className="w-3.5 h-3.5" />
                  تفعيل التحكم عن بُعد
                </>
              )}
            </button>
            {!isCurrentDefault && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSetDefault(bridgeState.pairedNode!.nodeId)}
                className="py-1.5 px-2 rounded-lg text-[10px] font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center gap-1"
              >
                <Star className="w-3 h-3 text-amber-400" />
                افتراضي
              </button>
            )}
          </div>

          {/* Domain Allowlist */}
          <div className="pt-2 border-t border-white/5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-300 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                المواقع المسموح التحكم بها (Allowlist)
              </span>
              {currentTabDomain && !isCurrentDomainAllowed && (
                <button
                  type="button"
                  onClick={() => handleAddDomain(currentTabDomain)}
                  className="text-[10px] px-2 py-0.5 rounded bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30"
                >
                  + اسمح لـ {currentTabDomain}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1">
              {(bridgeState.pairedNode.allowedDomains || []).map((domain) => (
                <span
                  key={domain}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-slate-200"
                >
                  {domain}
                  <button
                    type="button"
                    onClick={() => handleRemoveDomain(domain)}
                    className="text-slate-400 hover:text-rose-400"
                    title="حذف"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="أضف نطاقاً (مثلاً: turbo-eg.com)"
                className="flex-1 bg-[#1a1a20] border border-white/10 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-100 outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                disabled={busy || !newDomain.trim()}
                onClick={() => handleAddDomain(newDomain)}
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* All Linked Browsers Under This Account */}
      <div className="p-3 rounded-xl bg-[#131317] border border-white/10 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-200 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-indigo-400" />
            متصفحات الحساب ({remoteNodes.length})
          </span>
          <button
            type="button"
            onClick={loadRemoteNodes}
            className="p-1 rounded text-slate-400 hover:text-white"
            title="تحديث"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {remoteNodes.length === 0 ? (
          <div className="text-[10px] text-slate-500">لا توجد متصفحات مربوطة بعد.</div>
        ) : (
          <div className="space-y-1.5">
            {remoteNodes.map((n) => {
              const remoteOn = n.remoteControlEnabled !== false;
              return (
                <div
                  key={n.id}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#1a1a20] border border-white/5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        n.status === 'ONLINE'
                          ? remoteOn
                            ? 'bg-emerald-400'
                            : 'bg-amber-400'
                          : 'bg-slate-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate flex items-center gap-1">
                        <span className="truncate">{n.label}</span>
                        {bridgeState.pairedNode?.nodeId === n.id && (
                          <span className="text-[9px] text-indigo-400 shrink-0">(الحالي)</span>
                        )}
                        {n.isDefault && <span className="text-[9px] text-amber-300 shrink-0">★</span>}
                        {n.isBusy && (
                          <span className="text-[8px] px-1 rounded bg-indigo-500/20 text-indigo-300 shrink-0">
                            BUSY
                          </span>
                        )}
                      </div>
                      <div className="text-[9px] text-slate-400 font-mono truncate">
                        {n.browserType} • {n.status} • {remoteOn ? 'Remote ON' : 'Standby'}
                        {n.deviceName ? ` • ${n.deviceName}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {!n.isDefault && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSetDefault(n.id)}
                        className="p-1 text-slate-400 hover:text-amber-300"
                        title="تعيين كافتراضي"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleRemoteControl(n.id, !remoteOn)}
                      className={`p-1 ${
                        remoteOn ? 'text-emerald-400 hover:text-amber-300' : 'text-amber-400 hover:text-emerald-300'
                      }`}
                      title={remoteOn ? 'إيقاف التحكم عن بُعد' : 'تفعيل التحكم عن بُعد'}
                    >
                      {remoteOn ? <PauseCircle className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRevokeNode(n.id)}
                      className="p-1 text-slate-400 hover:text-rose-400"
                      title="فصل نهائي (Revoke)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Command Audit Feed */}
      <div className="p-3 rounded-xl bg-[#131317] border border-white/10 space-y-2">
        <div className="font-semibold text-slate-200 flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-emerald-400" />
          سجل أوامر الوكيل الحية ({bridgeState.commandFeed.length})
        </div>
        {bridgeState.commandFeed.length === 0 ? (
          <div className="text-[10px] text-slate-500">لم يتم استقبال أوامر بعد.</div>
        ) : (
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {bridgeState.commandFeed.slice(0, 10).map((item) => (
              <div
                key={item.commandId}
                className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-[#1a1a20]"
              >
                <span className="font-mono text-slate-200 truncate">{item.actionType}</span>
                <span
                  className={`font-mono px-1.5 py-0.5 rounded ${
                    item.status === 'SUCCESS'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : item.status === 'BLOCKED' || item.status === 'ABORTED'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
