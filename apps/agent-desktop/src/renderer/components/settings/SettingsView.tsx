import React, { useEffect, useState } from 'react';
import { Bell, Download, FolderOpen, Info, Palette, Plug, RefreshCw, Sparkles, Terminal, User, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import type { LayoutMode, SidebarDensity } from '@shared/contract';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { AppState } from '@/hooks/useAppState';
import { UPDATE_MESSAGES, type UpdaterState } from '@/hooks/useUpdater';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';
import { playCompletionChime } from '@/lib/sound';
import { ACCENT_PRESETS } from '@/lib/theme';
import { ConnectionsPanel } from './ConnectionsPanel';
import { LocalServersSection, WorkspaceFolderSection } from './LocalToolsSections';

export type SettingsSection = 'account' | 'appearance' | 'general' | 'workspace' | 'local-servers' | 'connections' | 'updates' | 'about';

export interface SettingsViewProps {
  app: AppState;
  updater: UpdaterState;
  section: SettingsSection;
  onSectionChange(section: SettingsSection): void;
  onOpenWhatsNew(): void;
}

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: React.ElementType }> = [
  { id: 'account', label: 'الحساب', icon: User },
  { id: 'appearance', label: 'المظهر', icon: Palette },
  { id: 'general', label: 'الإشعارات والنافذة', icon: Bell },
  { id: 'workspace', label: 'مجلد العمل', icon: FolderOpen },
  { id: 'local-servers', label: 'الخوادم المحلية (MCP)', icon: Terminal },
  { id: 'connections', label: 'الاتصالات والتكاملات', icon: Plug },
  { id: 'updates', label: 'التحديثات', icon: Download },
  { id: 'about', label: 'حول', icon: Info },
];

const THEMES: Array<{ value: 'light' | 'dark' | 'system'; label: string }> = [
  { value: 'light', label: 'فاتح' },
  { value: 'dark', label: 'داكن' },
  { value: 'system', label: 'حسب النظام' },
];

const DENSITIES: Array<{ value: SidebarDensity; label: string }> = [
  { value: 'default', label: 'افتراضي' },
  { value: 'compact', label: 'مدمج' },
  { value: 'extra-compact', label: 'فائق الصغر' },
];

const LAYOUT_MODES: Array<{ value: LayoutMode; label: string }> = [
  { value: 'pro', label: 'متقدم' },
  { value: 'simple', label: 'بسيط' },
];

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3 last:border-b-0">
    <span className="text-sm text-foreground">{label}</span>
    {children}
  </div>
);

export const SettingsView: React.FC<SettingsViewProps> = ({ app, updater, section, onSectionChange, onOpenWhatsNew }) => {
  const [platform, setPlatform] = useState('');
  const [shortcut, setShortcut] = useState(app.settings.globalShortcut);

  useEffect(() => {
    setShortcut(app.settings.globalShortcut);
  }, [app.settings.globalShortcut]);

  useEffect(() => {
    let alive = true;
    void bridge().app.getPlatform().then((p) => {
      if (alive) setPlatform(p);
    });
    return () => {
      alive = false;
    };
  }, []);

  const currentSection = SECTIONS.find((item) => item.id === section) ?? SECTIONS[0];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <PageHeader>
        <h1 className="flex-1 text-lg font-semibold text-foreground">الإعدادات</h1>
      </PageHeader>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="أقسام الإعدادات" className="w-56 shrink-0 overflow-y-auto border-e border-border/70 p-2">
          {SECTIONS.map((item) => {
            const Icon = item.icon;
            const selected = item.id === section;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={selected ? 'page' : undefined}
                onClick={() => onSectionChange(item.id)}
                className={cn(
                  'flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-start text-[13px] transition-colors cursor-pointer active:scale-[0.97]',
                  selected
                    ? 'bg-surface-hover font-medium text-petrol'
                    : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[720px] px-6 py-5">
            <h2 className="pb-2 text-base font-semibold text-foreground">{currentSection.label}</h2>

            {section === 'account' && (
              <div>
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
                    onClick={() => void app.logout()}
                  >
                    تسجيل الخروج
                  </Button>
                </div>
              </div>
            )}

            {section === 'appearance' && (
              <div>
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
                          app.settings.theme === theme.value
                            ? 'bg-card text-foreground shadow-2xs'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {theme.label}
                      </button>
                    ))}
                  </div>
                </Row>

                <Row label="كثافة القائمة الجانبية">
                  <div role="group" aria-label="كثافة القائمة الجانبية" className="inline-flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5">
                    {DENSITIES.map((d) => {
                      const active = (app.settings.sidebarDensity ?? 'default') === d.value;
                      return (
                        <button
                          key={d.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void app.updateSettings({ sidebarDensity: d.value })}
                          className={cn(
                            'rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors cursor-pointer',
                            active ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </Row>

                <Row label="وضع الواجهة">
                  <div role="group" aria-label="وضع الواجهة" className="inline-flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5">
                    {LAYOUT_MODES.map((m) => {
                      const active = (app.settings.layoutMode ?? 'pro') === m.value;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void app.updateSettings({ layoutMode: m.value })}
                          className={cn(
                            'rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors cursor-pointer',
                            active ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </Row>

                <Row label="لون التمييز">
                  <div role="group" aria-label="لون التمييز" className="flex flex-wrap items-center gap-1.5">
                    {ACCENT_PRESETS.map((preset) => {
                      const current = app.settings.accentColor || 'default';
                      const active = current === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void app.updateSettings({ accentColor: preset.id === 'default' ? null : preset.id })}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px] transition-colors cursor-pointer',
                            active
                              ? 'border-petrol bg-petrol-tint font-medium text-foreground'
                              : 'border-border/70 bg-surface text-muted-foreground hover:text-foreground',
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="size-3 rounded-full border border-border/60"
                            style={{ backgroundColor: `var(${preset.cssVar})` }}
                          />
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </Row>

                <Row label="تلوين الخلفية بلون التمييز والشركة">
                  <Switch
                    ariaLabel="تلوين الخلفية بلون التمييز والشركة"
                    checked={app.settings.tintedCanvas !== false}
                    onCheckedChange={(checked) => void app.updateSettings({ tintedCanvas: checked })}
                  />
                </Row>

                <Row label="اقتراحات الكتابة التلقائية (Tab)">
                  <Switch
                    ariaLabel="اقتراحات الكتابة التلقائية"
                    checked={app.settings.promptSuggestions !== false}
                    onCheckedChange={(checked) => void app.updateSettings({ promptSuggestions: checked })}
                  />
                </Row>

                <Row label="اقتراح جدولة المهام المتكررة">
                  <Switch
                    ariaLabel="اقتراح جدولة المهام المتكررة"
                    checked={app.settings.repeatTaskOffers !== false}
                    onCheckedChange={(checked) => void app.updateSettings({ repeatTaskOffers: checked })}
                  />
                </Row>
              </div>
            )}

            {section === 'general' && (
              <div>
                <Row label="إشعارات سطح المكتب">
                  <Switch
                    ariaLabel="إشعارات سطح المكتب"
                    checked={app.settings.notificationsEnabled}
                    onCheckedChange={(checked) => void app.updateSettings({ notificationsEnabled: checked })}
                  />
                </Row>
                <Row label="صوت اكتمال الرد">
                  <span className="flex items-center gap-2">
                    <Volume2 className="size-4 text-muted-foreground" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      aria-label="مستوى صوت اكتمال الرد"
                      value={app.settings.soundVolume ?? 40}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        void app.updateSettings({ soundVolume: val });
                      }}
                      onMouseUp={() => playCompletionChime(app.settings.soundVolume ?? 40)}
                      className="w-28 accent-petrol cursor-pointer"
                    />
                    <span className="w-9 text-end font-mono text-[12px] tabular-nums text-muted-foreground">
                      {app.settings.soundVolume ?? 40}%
                    </span>
                  </span>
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
                        if (event.key === 'Enter' && shortcut.trim()) {
                          void app.updateSettings({ globalShortcut: shortcut.trim() });
                        }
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
              </div>
            )}

            {section === 'workspace' && <WorkspaceFolderSection app={app} />}

            {section === 'local-servers' && <LocalServersSection app={app} />}

            {section === 'connections' && <ConnectionsPanel serverUrl={app.serverUrl} />}

            {section === 'updates' && (
              <div>
                <Row label="الحالة">
                  <span className="inline-flex max-w-[16rem] items-center gap-1.5 text-end text-[13px] text-muted-foreground">
                    {(updater.checking || updater.stage === 'downloading' || updater.stage === 'checking') && (
                      <RefreshCw className="size-3.5 shrink-0 animate-spin" />
                    )}
                    <span className="truncate">
                      {updater.stage === 'idle'
                        ? 'لم يُفحص بعد'
                        : UPDATE_MESSAGES[updater.stage]({
                            stage: updater.stage,
                            version: updater.version,
                            percent: updater.percent,
                            message: updater.message,
                          })}
                    </span>
                  </span>
                </Row>
                <div className="flex flex-wrap items-center gap-2 pt-3">
                  <Button size="sm" variant="outline" className="h-8 text-[13px]" disabled={updater.checking} onClick={() => void updater.check()}>
                    فحص الآن
                  </Button>
                  {app.version && (
                    <Button size="sm" variant="outline" className="h-8 text-[13px]" onClick={onOpenWhatsNew}>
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
              </div>
            )}

            {section === 'about' && (
              <div>
                <Row label="الإصدار">
                  <span className="font-mono text-[13px] tabular-nums text-muted-foreground" dir="ltr">
                    v{app.version}
                  </span>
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
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
