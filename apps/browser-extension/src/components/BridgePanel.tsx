import React, { useEffect, useState } from 'react';
import {
  Activity,
  Globe,
  Link2,
  OctagonAlert,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unplug,
} from 'lucide-react';
import {
  BridgeRuntimeState,
  RemoteBrowserNode,
  TabContext,
} from '../types/extension';
import {
  listRemoteBrowserNodes,
  pairCurrentBrowser,
  revokeRemoteBrowserNode,
  updateRemoteBrowserNode,
} from '../services/api';
import { bridgeRuntime } from '../services/chrome';
import { extractDomainForAllowlist } from '../background/allowlist';

interface BridgePanelProps {
  activeTab: TabContext | null;
  bridgeState: BridgeRuntimeState;
  onBridgeStateChange: (state: BridgeRuntimeState) => void;
}

export const BridgePanel: React.FC<BridgePanelProps> = ({
  activeTab,
  bridgeState,
  onBridgeStateChange,
}) => {
  const [label, setLabel] = useState('Chrome الشغل');
  const [browserType, setBrowserType] = useState('chrome');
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
  }, [bridgeState.connected, bridgeState.pairedNode?.nodeId]);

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
        label: label.trim() || 'My Browser',
        browserType,
        allowedDomains: initialDomains,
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
          <p className="text-[10px] text-slate-400">
            يمكنك ربط عدة متصفحات أو بروفايلات تحت نفس الحساب وإدارتها مركزياً.
          </p>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="اسم المتصفح (مثلاً: Chrome الإعلانات)"
            className="w-full bg-[#1a1a20] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500"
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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  bridgeState.connected ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <div>
                <div className="font-bold text-slate-100">{bridgeState.pairedNode.label}</div>
                <div className="text-[10px] font-mono text-slate-400">
                  {bridgeState.connected ? 'ONLINE' : 'RECONNECTING...'} •{' '}
                  {bridgeState.pairedNode.browserType}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleRevokeNode(bridgeState.pairedNode!.nodeId)}
              className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10"
              title="فصل هذا المتصفح"
            >
              <Unplug className="w-4 h-4" />
            </button>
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
            {remoteNodes.map((n) => (
              <div
                key={n.id}
                className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-[#1a1a20] border border-white/5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      n.status === 'ONLINE' ? 'bg-emerald-400' : 'bg-slate-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100 truncate">
                      {n.label}
                      {bridgeState.pairedNode?.nodeId === n.id && (
                        <span className="mr-1 text-[9px] text-indigo-400">(الحالي)</span>
                      )}
                    </div>
                    <div className="text-[9px] text-slate-400 font-mono">
                      {n.browserType} • {n.status}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRevokeNode(n.id)}
                  className="p-1 text-slate-400 hover:text-rose-400"
                  title="فصل نهائي (Revoke)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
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
