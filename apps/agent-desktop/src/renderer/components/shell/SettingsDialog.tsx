import React, { useEffect, useState } from 'react';
import { FolderOpen, Plug, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { LocalMcpServerConfig } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/cn';
import type { AppState } from '@/hooks/useAppState';
import { bridge } from '@/lib/desktopTransport';
import { UPDATE_MESSAGES, type UpdaterState } from '@/hooks/useUpdater';
import { Dialog } from './Dialog';

export interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  app: AppState;
  updater: UpdaterState;
  onOpenWhatsNew?: () => void;
}

const THEMES: Array<{ value: 'light' | 'dark' | 'system'; label: string }> = [
  { value: 'light', label: 'فاتح' },
  { value: 'dark', label: 'داكن' },
  { value: 'system', label: 'حسب النظام' },
];

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3 last:border-b-0">
    <span className="text-sm text-foreground">{label}</span>
    {children}
  </div>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="border-t border-border/70 px-5 py-4 first:border-t-0">
    <h3 className="mb-1 text-[13px] font-medium text-muted-foreground">{title}</h3>
    {children}
  </section>
);

/** Account, appearance, notifications, window, updates and about — one surface, hairline rows. */
export const SettingsDialog: React.FC<SettingsDialogProps> = ({ open, onClose, app, updater, onOpenWhatsNew }) => {
  const [platform, setPlatform] = useState('');
  const [shortcut, setShortcut] = useState(app.settings.globalShortcut);
  const [mcpName, setMcpName] = useState('');
  const [mcpCommand, setMcpCommand] = useState('npx');
  const [mcpArgs, setMcpArgs] = useState('');
  const [pingingId, setPingingId] = useState<string | null>(null);

  const pickWorkspace = async () => {
    const res = await bridge().localWorkspace?.pickFolder?.();
    if (!res) return;
    if (!res.success) {
      toast.error(res.error || 'تعذر اختيار المجلد');
      return;
    }
    if (res.folderPath) {
      if (await app.updateSettings({ localWorkspacePath: res.folderPath })) toast.success('تم ربط مجلد العمل المحلي الآمن');
    }
  };

  const localMcps = app.settings.localMcpServers ?? [];
  const addLocalMcp = async () => {
    if (!mcpName.trim()) {
      toast.error('أدخل اسمًا لخادم MCP المحلي');
      return;
    }
    const next: LocalMcpServerConfig = {
      id: `mcp_${Date.now()}`,
      name: mcpName.trim(),
      command: mcpCommand,
      args: mcpArgs.trim() ? mcpArgs.trim().split(/\s+/) : [],
      enabled: true,
    };
    if (!(await app.updateSettings({ localMcpServers: [...localMcps, next] }))) return;
    setMcpName('');
    setMcpArgs('');
    toast.success(`تمت إضافة خادم MCP المحلي «${next.name}»`);
  };

  const pingLocalMcp = async (server: LocalMcpServerConfig) => {
    setPingingId(server.id);
    try {
      const res = await bridge().localMcp?.ping?.(server);
      if (!res?.success) toast.error(res?.error || 'تعذر اختبار الخادم');
      else if (res.ok) toast.success(res.detail);
      else toast.error(res.detail);
    } finally {
      setPingingId(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    setShortcut(app.settings.globalShortcut);
    void bridge().app.getPlatform().then(setPlatform);
  }, [open, app.settings.globalShortcut]);

  return (
    <Dialog open={open} onClose={onClose} title="الإعدادات">
      <div className="max-h-[78vh] overflow-y-auto">
      <Section title="الحساب">
        <Row label="الاسم">
          <span className="text-[13px] text-muted-foreground">{app.user?.name}</span>
        </Row>
        <Row label="البريد الإلكتروني">
          <span className="text-[13px] text-muted-foreground" dir="ltr">
            {app.user?.email}
          </span>
        </Row>
        <Row label="الشركة">
          <span className="text-[13px] text-muted-foreground">{app.branding?.name || app.user?.companyName}</span>
        </Row>
        <div className="pt-3">
          <Button
            variant="outline"
            size="sm"
            className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              onClose();
              void app.logout();
            }}
          >
            تسجيل الخروج
          </Button>
        </div>
      </Section>

      <Section title="المظهر">
        <Row label="الثيم">
          <div role="group" aria-label="الثيم" className="inline-flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5">
            {THEMES.map((theme) => (
              <button
                key={theme.value}
                type="button"
                aria-pressed={app.settings.theme === theme.value}
                onClick={() => void app.updateSettings({ theme: theme.value })}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors cursor-pointer',
                  app.settings.theme === theme.value ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {theme.label}
              </button>
            ))}
          </div>
        </Row>
      </Section>

      <Section title="الإشعارات والنافذة">
        <Row label="إشعارات سطح المكتب">
          <Switch
            ariaLabel="إشعارات سطح المكتب"
            checked={app.settings.notificationsEnabled}
            onCheckedChange={(checked) => void app.updateSettings({ notificationsEnabled: checked })}
          />
        </Row>
        <Row label="الإخفاء إلى شريط المهام عند الإغلاق">
          <Switch
            ariaLabel="الإخفاء إلى شريط المهام عند الإغلاق"
            checked={app.settings.minimizeToTray}
            onCheckedChange={(checked) => void app.updateSettings({ minimizeToTray: checked })}
          />
        </Row>
        <Row label="التشغيل مع ويندوز">
          <Switch
            ariaLabel="التشغيل مع ويندوز"
            checked={app.settings.launchAtLogin}
            onCheckedChange={(checked) => void app.updateSettings({ launchAtLogin: checked })}
          />
        </Row>
        <Row label="اختصار السؤال السريع">
          <span className="flex items-center gap-1.5">
            <input
              type="text"
              value={shortcut}
              onChange={(event) => setShortcut(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && shortcut.trim()) void app.updateSettings({ globalShortcut: shortcut.trim() });
              }}
              aria-label="اختصار السؤال السريع"
              dir="ltr"
              className="h-8 w-44 rounded-md border border-border/70 bg-surface-subtle px-2 font-mono text-[13px] text-foreground focus:border-ring focus:outline-none"
            />
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-3 text-[13px]"
              disabled={!shortcut.trim() || shortcut.trim() === app.settings.globalShortcut}
              onClick={() => void app.updateSettings({ globalShortcut: shortcut.trim() })}
            >
              حفظ
            </Button>
          </span>
        </Row>
        {app.shortcutActive === false && (
          <p className="pt-2 text-[13px] text-warning">الاختصار غير مفعّل: محجوز لبرنامج آخر.</p>
        )}
      </Section>

      <Section title="مجلد العمل المحلي الآمن (Sandbox)">
        <Row label="المجلد المصرح به">
          <span className="max-w-[14rem] truncate font-mono text-[12px] text-muted-foreground" dir="ltr" title={app.settings.localWorkspacePath || undefined}>
            {app.settings.localWorkspacePath || 'غير محدد'}
          </span>
        </Row>
        <div className="flex items-center gap-2 pt-2">
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[13px]" onClick={() => void pickWorkspace()}>
            <FolderOpen className="size-3.5" />
            اختيار مجلد
          </Button>
          {app.settings.localWorkspacePath && (
            <Button size="sm" variant="ghost" className="h-8 text-[13px] text-destructive" onClick={() => void app.updateSettings({ localWorkspacePath: null })}>
              إزالة الربط
            </Button>
          )}
        </div>
      </Section>

      <Section title="خوادم MCP المحلية (stdio — للمالك والمدير)">
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="text"
              value={mcpName}
              onChange={(e) => setMcpName(e.target.value)}
              placeholder="الاسم (مثلًا: ERP)"
              className="h-8 rounded-md border border-border/70 bg-surface-subtle px-2 text-[12px] text-foreground"
            />
            <select
              value={mcpCommand}
              onChange={(e) => setMcpCommand(e.target.value)}
              className="h-8 rounded-md border border-border/70 bg-surface-subtle px-2 font-mono text-[12px] text-foreground"
            >
              <option value="npx">npx</option>
              <option value="node">node</option>
              <option value="uvx">uvx</option>
              <option value="python">python</option>
            </select>
            <input
              type="text"
              dir="ltr"
              value={mcpArgs}
              onChange={(e) => setMcpArgs(e.target.value)}
              placeholder="-y server-pkg"
              className="h-8 rounded-md border border-border/70 bg-surface-subtle px-2 font-mono text-[12px] text-foreground"
            />
          </div>
          <Button size="sm" variant="outline" className="h-7 gap-1 text-[12px]" onClick={() => void addLocalMcp()}>
            <Plug className="size-3.5" />
            إضافة خادم محلي
          </Button>
          {localMcps.length > 0 && (
            <ul className="divide-y divide-border/60 rounded-lg border border-border/70 bg-surface-subtle">
              {localMcps.map((srv) => (
                <li key={srv.id} className="flex items-center gap-2 px-2.5 py-1.5 text-[12px]">
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">{srv.name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">{srv.command}</span>
                  <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" disabled={pingingId === srv.id} onClick={() => void pingLocalMcp(srv)}>
                    {pingingId === srv.id ? 'يفحص…' : 'فحص'}
                  </Button>
                  <button
                    type="button"
                    aria-label={`حذف ${srv.name}`}
                    onClick={() => void app.updateSettings({ localMcpServers: localMcps.filter((item) => item.id !== srv.id) })}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section title="التحديثات">
        <Row label="الحالة">
          <span className="inline-flex max-w-[16rem] items-center gap-1.5 text-end text-[13px] text-muted-foreground">
            {(updater.checking || updater.stage === 'downloading' || updater.stage === 'checking') && (
              <RefreshCw className="size-3.5 shrink-0 animate-spin" />
            )}
            <span className="truncate">
              {updater.stage === 'idle' ? 'لم يُفحص بعد' : UPDATE_MESSAGES[updater.stage]({ stage: updater.stage, version: updater.version, percent: updater.percent, message: updater.message })}
            </span>
          </span>
        </Row>
        <div className="flex flex-wrap items-center gap-2 pt-3">
          <Button size="sm" variant="outline" className="h-8 text-[13px]" disabled={updater.checking} onClick={() => void updater.check()}>
            فحص الآن
          </Button>
          {onOpenWhatsNew && app.version && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-[13px]"
              onClick={() => {
                onClose();
                onOpenWhatsNew();
              }}
            >
              <Sparkles className="size-3.5" />
              ما الجديد في v{app.version}
            </Button>
          )}
          {updater.stage === 'downloaded' && (
            <Button size="sm" className="h-8 text-[13px]" onClick={updater.install}>
              إعادة التشغيل والتثبيت
            </Button>
          )}
        </div>
      </Section>

      <Section title="حول">
        <Row label="الإصدار">
          <span className="font-mono text-[13px] tabular-nums text-muted-foreground">v{app.version}</span>
        </Row>
        {platform && (
          <Row label="البيئة">
            <span className="text-end font-mono text-[13px] tabular-nums text-muted-foreground" dir="ltr">
              {platform}
            </span>
          </Row>
        )}
        <Row label="سجل الأخطاء">
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-[13px]"
            onClick={() => void bridge().app.showLog().then((result) => result.success || toast.error(result.error))}
          >
            فتح الملف
          </Button>
        </Row>
      </Section>
      </div>
    </Dialog>
  );
};
