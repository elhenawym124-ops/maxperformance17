import React, { useState } from 'react';
import {
  Terminal,
  Play,
  Bell,
  Copy,
  Check,
  Shield,
  AlertCircle,
  ExternalLink,
  MessageSquare,
  Code2,
  Cpu,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../components/ui/alert-dialog';
import { Button } from '../../../components/ui/button';
import { incidentTitle, type AiIncident } from './IncidentStreamPane';
import { errorText, incidentsApi, type ToolStatus } from './incidentsApi';

interface IncidentTraceInspectorProps {
  incident: AiIncident | null;
  isSuperAdmin: boolean;
  onRefresh: () => void;
}

const STATUS_VIEW: Record<ToolStatus['state'], { label: string; tone: string }> = {
  working: { label: 'رجعت تشتغل', tone: 'bg-success/10 border-success/40 text-success' },
  failing: { label: 'لسه بتفشل', tone: 'bg-destructive/10 border-destructive/40 text-destructive' },
  unused: { label: 'محدش استخدمها من وقت العطل', tone: 'bg-muted border-border text-muted-foreground' },
};

export const IncidentTraceInspector: React.FC<IncidentTraceInspectorProps> = ({
  incident,
  isSuperAdmin,
  onRefresh,
}) => {
  const [checking, setChecking] = useState(false);
  const [toolStatus, setToolStatus] = useState<ToolStatus | null>(null);
  const [notifying, setNotifying] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [copied, setCopied] = useState(false);
  const [stopping, setStopping] = useState(false);
  const api = incidentsApi(isSuperAdmin);

  if (!incident) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center text-muted-foreground dark:text-muted-foreground bg-muted dark:bg-muted">
        <Terminal className="h-8 w-8 mb-2 opacity-50" />
        <p className="text-xs font-semibold text-foreground dark:text-muted-foreground">
          اختر استثناءً أو عطلاً من القائمة
        </p>
        <p className="text-[11px] mt-1 max-w-xs leading-relaxed">
          ستظهر هنا لوحة التفتيش العميق للـ Payload والـ Root Cause مع أزرار الفحص التشغيلي المباشر.
        </p>
      </div>
    );
  }

  const handleCopyTrace = () => {
    const traceData = {
      incidentId: incident.id,
      toolName: incident.toolName,
      company: incident.companyName,
      category: incident.category,
      errorMessage: incident.errorMessage,
      arguments: incident.arguments,
      userMessage: incident.userMessage,
      timestamp: incident.createdAt,
    };
    navigator.clipboard.writeText(JSON.stringify(traceData, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCheck = async () => {
    setChecking(true);
    setNotice(null);
    try {
      const { data } = await api.toolStatus(incident.id);
      setToolStatus(data.status);
    } catch (err) {
      setToolStatus(null);
      setNotice({ ok: false, text: errorText(err, 'تعذر قراءة حالة الأداة') });
    } finally {
      setChecking(false);
    }
  };

  const handleNotifyTenant = async () => {
    setNotifying(true);
    try {
      const { data } = await api.notify(incident.id);
      setNotice({ ok: true, text: data.message });
    } catch (err) {
      setNotice({ ok: false, text: errorText(err, 'تعذر إرسال التنبيه') });
    } finally {
      setNotifying(false);
    }
  };

  const handleStop = async (allCompanies: boolean) => {
    setStopping(true);
    try {
      const { data } = await api.stopTool(incident.id, allCompanies);
      setNotice({ ok: true, text: data.message });
      onRefresh();
    } catch (err) {
      setNotice({ ok: false, text: errorText(err, 'تعذر إيقاف الأداة') });
    } finally {
      setStopping(false);
      setConfirmStop(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-muted dark:bg-muted overflow-y-auto">
      {/* Header bar of the inspector */}
      <div className="p-4 border-b border-border dark:border-border bg-white dark:bg-muted sticky top-0 z-10 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={`text-xs font-bold text-foreground ${incident.isTool ? 'font-mono' : ''}`}>
              {incidentTitle(incident)}
            </span>
            {incident.model && (
              <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-muted dark:bg-muted text-foreground dark:text-muted-foreground border border-border dark:border-border">
                {incident.model}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyTrace}
              className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-border dark:border-border bg-white dark:bg-muted text-foreground dark:text-muted-foreground hover:bg-muted dark:hover:bg-muted transition-all active:scale-[0.97] cursor-pointer"
              title="نسخ تفاصيل الخطأ"
            >
              {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
              <span className="text-[10px] font-mono">{copied ? 'تم النسخ' : 'نسخ Trace'}</span>
            </button>
          </div>
        </div>

        {/* Operational Trigger Bar (2026 SaaS Actions) */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border dark:border-border text-xs">
          {incident.isTool && (
            <button
              type="button"
              onClick={handleCheck}
              disabled={checking}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/90 active:scale-[0.97] text-white font-medium shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
            >
              <Play className={`h-3 w-3 ${checking ? 'animate-spin' : ''}`} />
              <span>حالة الأداة بعد العطل</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleNotifyTenant}
            disabled={notifying}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border dark:border-border bg-white dark:bg-muted hover:bg-muted dark:hover:bg-muted active:scale-[0.97] text-foreground dark:text-muted-foreground font-medium transition-all disabled:opacity-50 cursor-pointer"
          >
            <Bell className="h-3 w-3 text-warning" />
            <span>إشعار التاجر بالخلل</span>
          </button>

          {incident.isTool && (
            <button
              type="button"
              onClick={() => setConfirmStop(true)}
              disabled={stopping || incident.isolated}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-destructive/40 bg-card text-destructive text-xs font-medium transition-all active:scale-[0.97] cursor-pointer hover:bg-destructive/10 disabled:opacity-50 disabled:cursor-default"
            >
              <Shield className="h-3 w-3" />
              <span>{incident.isolated ? 'الأداة موقوفة' : 'إيقاف الأداة'}</span>
            </button>
          )}
        </div>

        {notice && (
          <div
            role="status"
            className={`p-2 rounded-lg border text-[11px] leading-relaxed ${
              notice.ok ? 'bg-success/10 border-success/40 text-success' : 'bg-destructive/10 border-destructive/40 text-destructive'
            }`}
          >
            {notice.text}
          </div>
        )}

        {toolStatus && (
          <div role="status" className={`p-2.5 rounded-lg border text-xs space-y-1 ${STATUS_VIEW[toolStatus.state].tone}`}>
            <p className="font-bold">{STATUS_VIEW[toolStatus.state].label}</p>
            {toolStatus.lastAt && (
              <p className="text-[11px]">
                نجحت <span className="font-mono tabular-nums">{toolStatus.okCount}</span> · فشلت{' '}
                <span className="font-mono tabular-nums">{toolStatus.failedCount}</span> · آخر استخدام{' '}
                {new Date(toolStatus.lastAt).toLocaleString('ar-EG')}
              </p>
            )}
            {toolStatus.state === 'failing' && toolStatus.lastError && (
              <p className="font-mono text-[11px] break-all" dir="ltr">{toolStatus.lastError}</p>
            )}
          </div>
        )}
      </div>

      <AlertDialog open={confirmStop} onOpenChange={setConfirmStop}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>إيقاف <span className="font-mono" dir="ltr">{incident.toolName}</span>؟</AlertDialogTitle>
            <AlertDialogDescription>
              الوكلاء مش هيقدروا يستخدموها لحد ما تتشغل تاني.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={stopping}>إلغاء</AlertDialogCancel>
            {isSuperAdmin && (
              <Button variant="outline" disabled={stopping} onClick={() => handleStop(true)}>عن كل الشركات</Button>
            )}
            <Button variant="destructive" disabled={stopping} onClick={() => handleStop(false)}>
              {isSuperAdmin ? `عن ${incident.companyName} بس` : 'إيقاف'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Deep Inspection Body */}
      <div className="p-4 space-y-4 text-xs font-sans text-right">
        {/* Section 1: User Prompt Grounding */}
        {incident.userMessage && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground dark:text-muted-foreground">
              <MessageSquare className="h-3.5 w-3.5 text-primary" />
              <span>سياق رسالة المستخدم قبل الاستدعاء</span>
            </div>
            <div className="p-3 rounded-xl border border-border dark:border-border bg-white dark:bg-muted text-foreground dark:text-muted-foreground leading-relaxed shadow-2xs">
              <p className="whitespace-pre-line text-pretty">{incident.userMessage}</p>
            </div>
          </div>
        )}

        {/* Section 2: Error Root Cause */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-destructive dark:text-destructive">
            <AlertCircle className="h-3.5 w-3.5" />
            <span>رسالة الخطأ المرتجعة (Root Cause Error)</span>
          </div>
          <div className="p-3 rounded-xl border border-destructive/80 dark:border-destructive/60 bg-destructive/10 dark:bg-destructive/15 text-destructive dark:text-destructive font-mono text-[11px] leading-relaxed break-all">
            {incident.errorMessage || 'Unknown system error'}
          </div>
        </div>

        {/* Section 3: Tool Payload Inspector */}
        {incident.isTool && <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground dark:text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Code2 className="h-3.5 w-3.5 text-info" />
              <span>المدخلات الممررة للأداة (Tool Arguments JSON)</span>
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">
              {Object.keys(incident.arguments || {}).length} Fields
            </span>
          </div>
          <div className="rounded-xl border border-border dark:border-border bg-muted dark:bg-black p-3.5 text-muted-foreground font-mono text-[11px] overflow-x-auto dir-ltr text-left leading-relaxed">
            <pre dir="ltr" className="whitespace-pre-wrap">
              {JSON.stringify(incident.arguments, null, 2)}
            </pre>
          </div>
        </div>}

        {/* Section 4: Stack Trace (if available) */}
        {incident.stack && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-muted-foreground dark:text-muted-foreground">
              تفاصيل الـ Stack Trace البرمجي:
            </div>
            <div className="rounded-xl border border-border dark:border-border bg-muted dark:bg-black p-3 text-muted-foreground font-mono text-[10px] overflow-x-auto dir-ltr text-left max-h-48">
              <pre className="whitespace-pre-wrap">{incident.stack}</pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
