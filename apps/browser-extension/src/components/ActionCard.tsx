import React from 'react';
import { MousePointerClick, Eye, Check, X, Loader2, ShieldAlert } from 'lucide-react';
import { ActionState, ChatMessage } from '../types/extension';
import { ACTION_LABELS, actionTier, describeAction } from '../services/agentRuntime';

interface ActionCardProps {
  message: ChatMessage;
  busy: boolean;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onAllowSite: (domain: string, messageId: string) => void;
}

const STATE_STYLE: Record<ActionState, { ring: string; text: string; icon: 'check' | 'x' | 'loader' | 'none' }> = {
  pending: { ring: 'border-white/10', text: 'text-indigo-300', icon: 'none' },
  running: { ring: 'border-indigo-500/50', text: 'text-indigo-300', icon: 'loader' },
  done: { ring: 'border-emerald-500/40', text: 'text-emerald-400', icon: 'check' },
  failed: { ring: 'border-rose-500/40', text: 'text-rose-400', icon: 'x' },
  rejected: { ring: 'border-white/10', text: 'text-slate-500', icon: 'x' },
  blocked: { ring: 'border-amber-500/50', text: 'text-amber-300', icon: 'none' },
};

export const ActionCard: React.FC<ActionCardProps> = ({ message, busy, onApprove, onReject, onAllowSite }) => {
  const action = message.action;
  if (!action) return null;

  const write = actionTier(action.action) === 'write';
  const state: ActionState = message.actionState || 'pending';
  const style = STATE_STYLE[state];
  const label = ACTION_LABELS[action.action] || action.action;
  const detail = describeAction(action);

  return (
    <div
      className={`w-full rounded-xl border ${style.ring} ${write ? 'border-s-2 border-s-amber-400/70' : ''} bg-slate-900/80 px-3 py-2.5 space-y-1.5`}
      data-testid="agent-action-card"
      data-state={state}
    >
      <div className="flex items-center gap-2 text-[11px]">
        {write ? (
          <MousePointerClick className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        ) : (
          <Eye className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
        )}
        <span className={`font-semibold ${style.text}`}>{label}</span>
        {state === 'running' && <Loader2 className="w-3 h-3 text-indigo-300 animate-spin ms-auto" />}
        {state === 'done' && <Check className="w-3.5 h-3.5 text-emerald-400 ms-auto" />}
        {(state === 'failed' || state === 'rejected') && <X className="w-3.5 h-3.5 text-slate-500 ms-auto" />}
      </div>

      {detail && (
        <div dir="ltr" className="text-[10px] font-mono text-slate-400 break-all text-start">
          {detail}
        </div>
      )}
      {action.reason && <div className="text-[10px] text-slate-400 leading-relaxed">{action.reason}</div>}

      {state === 'failed' && message.actionError && (
        <div dir="ltr" className="text-[10px] font-mono text-rose-300 text-start">
          {message.actionError}
        </div>
      )}

      {state === 'pending' && (
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => onApprove(message.id)}
            disabled={busy}
            className="flex-1 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-[11px] font-semibold transition-all duration-150 active:scale-[0.97] active:bg-indigo-600 cursor-pointer disabled:cursor-default"
          >
            موافقة وتنفيذ
          </button>
          <button
            type="button"
            onClick={() => onReject(message.id)}
            disabled={busy}
            className="flex-1 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/5 disabled:opacity-40 text-[11px] font-medium transition-all duration-150 active:scale-[0.97] cursor-pointer disabled:cursor-default"
          >
            رفض
          </button>
        </div>
      )}

      {state === 'blocked' && message.requestDomain && (
        <div className="flex items-center gap-2 pt-0.5">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <button
            type="button"
            onClick={() => onAllowSite(message.requestDomain as string, message.id)}
            disabled={busy}
            className="flex-1 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 text-amber-200 text-[11px] font-semibold transition-all duration-150 active:scale-[0.97] cursor-pointer disabled:cursor-default"
          >
            السماح للمساعد بـ {message.requestDomain}
          </button>
        </div>
      )}
    </div>
  );
};
