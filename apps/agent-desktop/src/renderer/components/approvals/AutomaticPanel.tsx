import React, { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, AutomaticOverview, StandingRuleItem, TrustPolicyItem } from '@shared/contract';
import { approvalToolLabel, relativeAr } from '@/components/chat';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';
import { policyDisplayTitle } from './policyProfiles';

/** The rules of a playbook without its heading, which is written for the model. */
function ruleLines(instructions: string): string[] {
  const lines = instructions.split('\n').map((line) => line.trim());
  const rules = lines.filter((line) => line.startsWith('- ['));
  if (rules.length) return rules.map((line) => line.replace(/^- \[([^\]]*)\]\s*/, (_match, title: string) => (title ? `${title}: ` : '')));
  return lines.filter((line) => line && !line.startsWith('#') && !line.startsWith('>'));
}

const Row: React.FC<{ title: string; note: React.ReactNode; enabled: boolean; companyName?: string; children: React.ReactNode }> = ({
  title,
  note,
  enabled,
  companyName,
  children,
}) => (
  <li className="flex items-start gap-3 border-b border-border/60 px-5 py-3">
    <div className="min-w-0 flex-1">
      <p className={cn('text-sm font-medium', enabled ? 'text-foreground' : 'text-muted-foreground')}>
        {title}
        {companyName && <span className="font-normal text-muted-foreground">، {companyName}</span>}
      </p>
      <div className="text-[13px] text-muted-foreground">{note}</div>
    </div>
    <div className="flex h-5 shrink-0 items-center gap-2">{children}</div>
  </li>
);

/** What agents do without asking: automatic approvals and the rules they follow, each with its off switch. */
export const AutomaticPanel: React.FC<{ agents: AgentRecord[] }> = ({ agents }) => {
  const [data, setData] = useState<AutomaticOverview | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState<string[]>([]);

  const load = useCallback(async () => {
    setProblem('');
    const result = await bridge().control.listAutomatic();
    if (result.success) setData(result);
    else setProblem(result.error);
  }, []);
  useEffect(() => void load(), [load]);

  /** The row changes only after the server agreed: a switch that looks off must be off. */
  const change = async (id: string, run: () => Promise<{ success: boolean; error?: string }>, apply: (prev: AutomaticOverview) => AutomaticOverview) => {
    setSaving((prev) => [...prev, id]);
    try {
      const result = await run();
      if (result.success) setData((prev) => prev && apply(prev));
      else toast.error(result.error || 'تعذر حفظ التغيير');
    } finally {
      setSaving((prev) => prev.filter((item) => item !== id));
    }
  };
  const companyOf = (item: TrustPolicyItem | StandingRuleItem) => (item.elsewhere ? item.companyId : undefined);
  const switchPolicy = (item: TrustPolicyItem, enabled: boolean) =>
    change(
      item.id,
      () => bridge().control.toggleTrustPolicy(item.id, enabled, companyOf(item)),
      (prev) => ({ ...prev, policies: prev.policies.map((row) => (row.id === item.id ? { ...row, enabled } : row)) }),
    );
  const removePolicy = (item: TrustPolicyItem) =>
    change(
      item.id,
      () => bridge().control.deleteTrustPolicy(item.id, companyOf(item)),
      (prev) => ({ ...prev, policies: prev.policies.filter((row) => row.id !== item.id) }),
    );
  const switchRule = (item: StandingRuleItem, enabled: boolean) =>
    change(
      item.id,
      () => bridge().knowledge.toggleLearned(item.id, enabled, companyOf(item)),
      (prev) => ({ ...prev, rules: prev.rules.map((row) => (row.id === item.id ? { ...row, enabled } : row)) }),
    );

  const whose = (item: TrustPolicyItem) => {
    if (!item.agentId) return 'كل الوكلاء';
    const agent = agents.find(({ id }) => id === item.agentId);
    return agent ? agentTitle(agent).name : 'وكيل واحد';
  };

  if (!data) {
    return (
      <div className="px-5 pt-10 text-[15px] text-muted-foreground">
        <p role="status">{problem || 'جارٍ التحميل…'}</p>
        {problem && (
          <Button size="md" className="mt-3" onClick={() => void load()}>
            إعادة المحاولة
          </Button>
        )}
      </div>
    );
  }

  const heading = 'px-5 pb-1.5 pt-5 text-[13px] font-medium text-muted-foreground';
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-6">
      {data.missing.length > 0 && (
        <p role="alert" className="flex items-center gap-3 border-b border-border/70 px-5 py-2.5 text-[13px] text-destructive">
          تعذر تحميل كل بيانات {data.missing.join('، ') || 'الشركة'}
          <Button size="md" variant="ghost" onClick={() => void load()}>
            إعادة المحاولة
          </Button>
        </p>
      )}
      {!data.policies.length && !data.rules.length && !data.missing.length && (
        <p role="status" className="px-5 pt-10 text-[15px] text-muted-foreground">
          لا يعمل شيء تلقائيًا. كل إجراء ينتظر موافقتك.
        </p>
      )}

      {data.policies.length > 0 && (
        <section aria-label="إجراءات تُعتمد تلقائيًا">
          <h2 className={heading}>إجراءات تُعتمد تلقائيًا</h2>
          <ul>
            {data.policies.map((item) => {
              const label = policyDisplayTitle(item, approvalToolLabel(item.tool, {}));
              return (
                <Row
                  key={item.id}
                  title={label}
                  companyName={item.companyName}
                  enabled={item.enabled}
                  note={
                    <>
                      {whose(item)}
                      {item.maxPercent != null && (
                        <>
                          ، حتى <span className="tabular-nums">{item.maxPercent}%</span>
                        </>
                      )}
                      {item.maxValue != null && (
                        <>
                          ، حتى <span className="tabular-nums">{item.maxValue.toLocaleString('en-US')}</span> ج.م
                        </>
                      )}
                      {item.dailyAmountLimit != null && (
                        <>
                          ، بإجمالي يومي <span className="tabular-nums">{item.dailyAmountLimit.toLocaleString('en-US')}</span> ج.م
                        </>
                      )}
                      {item.dailyLimit != null ? (
                        <>
                          ، بحد أقصى <span className="tabular-nums">{item.dailyLimit}</span> يوميًا
                        </>
                      ) : (
                        <>، بدون حد يومي</>
                      )}
                      {Array.isArray(item.allowedDomains) && item.allowedDomains.length > 0 && (
                        <>، على: <span dir="ltr" className="font-mono">{item.allowedDomains.join(', ')}</span></>
                      )}
                      {item.expiresAt && <>، ينتهي {relativeAr(item.expiresAt)}</>}
                    </>
                  }
                >
                  {!item.enabled && (
                    <button
                      type="button"
                      aria-label={`حذف ${label}`}
                      title="حذف"
                      disabled={saving.includes(item.id)}
                      onClick={() => void removePolicy(item)}
                      className="text-muted-foreground transition-colors hover:text-destructive cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                  <Switch
                    ariaLabel={`${item.enabled ? 'إيقاف' : 'تشغيل'} ${label}`}
                    checked={item.enabled}
                    disabled={saving.includes(item.id)}
                    onCheckedChange={(enabled) => void switchPolicy(item, enabled)}
                  />
                </Row>
              );
            })}
          </ul>
        </section>
      )}

      {data.rules.length > 0 && (
        <section aria-label="قواعد يلتزم بها الوكلاء">
          <h2 className={heading}>قواعد يلتزم بها الوكلاء</h2>
          <ul>
            {data.rules.map((item) => {
              const lines = ruleLines(item.instructions);
              return (
                <Row
                  key={`${item.companyId}:${item.id}`}
                  title={item.name}
                  companyName={item.companyName}
                  enabled={item.enabled}
                  note={
                    <details>
                      <summary className="w-fit cursor-pointer hover:text-foreground">عرض المحتوى</summary>
                      <ul className="mt-1.5 max-w-[720px] list-disc space-y-1 ps-4 text-foreground/90">
                        {lines.map((line, index) => (
                          <li key={index} className="break-words">
                            {line}
                          </li>
                        ))}
                      </ul>
                    </details>
                  }
                >
                  <Switch
                    ariaLabel={`${item.enabled ? 'إيقاف' : 'تشغيل'} ${item.name}`}
                    checked={item.enabled}
                    disabled={saving.includes(item.id)}
                    onCheckedChange={(enabled) => void switchRule(item, enabled)}
                  />
                </Row>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
};
