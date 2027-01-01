import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Bell, Brain, Coins, Download, FolderOpen, Info, KeyRound, Laptop, Mic, Palette, Plug, RefreshCw, Search, ShieldCheck, Sparkles, Stethoscope, Terminal, User, Volume2, Webhook, X } from 'lucide-react';
import { toast } from 'sonner';
import type { AppSettings } from '@shared/contract';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { AppState } from '@/hooks/useAppState';
import { UPDATE_MESSAGES, type UpdaterState } from '@/hooks/useUpdater';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';
import { playCompletionChime } from '@/lib/sound';
import { ACCENT_PRESETS } from '@/lib/theme';
import { LayoutModeThumbnails, SidebarDensityThumbnails, ThemeThumbnails } from './AppearanceThumbnails';
import { BackupSettingsSection } from './BackupSettingsSection';
import { CapabilitiesSection } from './CapabilitiesSection';
import { ConnectionsPanel } from './ConnectionsPanel';
import { DevicesBridgeSection } from './DevicesBridgeSection';
import { LocalServersSection, WorkspaceFolderSection } from './LocalToolsSections';
import { MemoryContextSection } from './MemoryContextSection';
import { ShortcutRecorder } from './ShortcutRecorder';
import { SystemDoctorSection } from './SystemDoctorSection';
import { UsageBudgetSection } from './UsageBudgetSection';
import { VaultSettingsSection } from './VaultSettingsSection';
import { VoiceSettingsSection } from './VoiceSettingsSection';
import { WebhooksSettingsSection } from './WebhooksSettingsSection';

export type SettingsSection =
  | 'account'
  | 'devices'
  | 'appearance'
  | 'memory'
  | 'vault'
  | 'capabilities'
  | 'backup'
  | 'usage'
  | 'webhooks'
  | 'voice'
  | 'general'
  | 'workspace'
  | 'local-servers'
  | 'connections'
  | 'doctor'
  | 'updates'
  | 'about';

export interface SettingsViewProps {
  app: AppState;
  updater: UpdaterState;
  section: SettingsSection;
  onSectionChange(section: SettingsSection): void;
  onOpenWhatsNew(): void;
  onOpenPersonalize?: () => void;
}

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: React.ElementType }> = [
  { id: 'account', label: 'الحساب', icon: User },
  { id: 'devices', label: 'الأجهزة والمتصفح', icon: Laptop },
  { id: 'appearance', label: 'المظهر', icon: Palette },
  { id: 'memory', label: 'الذاكرة والسياق', icon: Brain },
  { id: 'vault', label: 'خزنة الدخول الآمن', icon: KeyRound },
  { id: 'capabilities', label: 'القدرات وأمان المهارات', icon: ShieldCheck },
  { id: 'backup', label: 'النسخ الاحتياطي والاستعادة', icon: Archive },
  { id: 'usage', label: 'الاستهلاك والميزانية', icon: Coins },
  { id: 'webhooks', label: 'استوديو الـ Webhooks', icon: Webhook },
  { id: 'voice', label: 'الصوت والإملاء', icon: Mic },
  { id: 'general', label: 'الإشعارات والنافذة', icon: Bell },
  { id: 'workspace', label: 'مجلد العمل', icon: FolderOpen },
  { id: 'local-servers', label: 'الخوادم المحلية (MCP)', icon: Terminal },
  { id: 'connections', label: 'الاتصالات والتكاملات', icon: Plug },
  { id: 'doctor', label: 'تشخيص النظام', icon: Stethoscope },
  { id: 'updates', label: 'التحديثات', icon: Download },
  { id: 'about', label: 'حول', icon: Info },
];

const SETTINGS_SEARCH_INDEX: Array<{ section: SettingsSection; title: string; keywords: string }> = [
  { section: 'account', title: 'الحساب وتسجيل الخروج', keywords: 'account email company logout حساب بريد شركة خروج' },
  { section: 'devices', title: 'الأجهزة المتصلة وتعدد الأجهزة والمتصفح', keywords: 'devices multi exclusive browser extension remote default أجهزة متصفح تعدد افتراضي تحكم عن بعد إضافة' },
  { section: 'appearance', title: 'الثيم والمظهر ولون التمييز', keywords: 'theme dark light accent glass grain font scale ثيم داكن فاتح خط لون شفافية' },
  { section: 'memory', title: 'الذاكرة والسياق وبروفايل التاجر', keywords: 'memory profile forget recall snapshot nudge cache ذاكرة سياق بروفايل نسيان تذكر' },
  { section: 'vault', title: 'خزنة الدخول الآمن للمتصفح (Vault & 2FA)', keywords: 'vault password login credentials totp 2fa browser autofill خزنة دخول باسورد كلمة مرور تحقق' },
  { section: 'capabilities', title: 'القدرات وأمان المهارات (Skills Guard)', keywords: 'capabilities skills tools security audit guard قدرات مهارات أدوات فحص أمان' },
  { section: 'backup', title: 'النسخ الاحتياطي ونقل الوكلاء وسلة المحذوفات', keywords: 'backup restore export import agent pack retention trash نسخ احتياطي تصدير استيراد استعادة محذوفات' },
  { section: 'usage', title: 'الاستهلاك والميزانية وتنبيهات الرصيد', keywords: 'usage budget credits spend limit alert tokens استهلاك ميزانية رصيد حد تنبيه توكنز' },
  { section: 'webhooks', title: 'استوديو الـ Webhooks الموقّعة (HMAC / n8n / Shopify / Bosta)', keywords: 'webhooks hmac n8n make shopify bosta paymob erp ويب هوك ربط أحداث' },
  { section: 'voice', title: 'الصوت والإملاء وقاموس المصطلحات', keywords: 'voice stt tts dictation vocabulary speed microphone صوت إملاء ميكروفون قاموس نطق سرعة' },
  { section: 'general', title: 'الإشعارات والاختصار العام والتشغيل التلقائي', keywords: 'notifications shortcut tray startup sound suggestions إشعارات اختصار صوت اقتراحات' },
  { section: 'workspace', title: 'مجلد العمل المحلي والمراقب التلقائي', keywords: 'workspace folder watcher csv files مجلد عمل محلي مراقب ملفات' },
  { section: 'local-servers', title: 'الخوادم المحلية (MCP)', keywords: 'mcp local servers stdio tools خوادم محلية أدوات' },
  { section: 'connections', title: 'الاتصالات والتكاملات', keywords: 'connections integrations webhook email slack اتصالات تكاملات' },
  { section: 'doctor', title: 'تشخيص النظام وفحص الصحة', keywords: 'doctor health diagnostics latency cdp ping تشخيص صحة فحص اتصال بطء' },
  { section: 'updates', title: 'تحديثات التطبيق وما الجديد', keywords: 'updates version changelog release تحديثات إصدار جديد' },
  { section: 'about', title: 'حول التطبيق وسجل الأخطاء', keywords: 'about log version platform حول سجل أخطاء' },
];

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3 last:border-b-0">
    <span className="text-sm text-foreground">{label}</span>
    {children}
  </div>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  app,
  updater,
  section,
  onSectionChange,
  onOpenWhatsNew,
  onOpenPersonalize,
}) => {
  const [platform, setPlatform] = useState('');
  const [shortcut, setShortcut] = useState(app.settings.globalShortcut);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setShortcut(app.settings.globalShortcut);
  }, [app.settings.globalShortcut]);

  // Type-to-Search inside Settings: typing any printable character outside editable fields focuses search.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length !== 1 || event.key === ' ') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[role="dialog"]'))
      ) {
        return;
      }
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return SETTINGS_SEARCH_INDEX.filter(
      (entry) => entry.title.toLowerCase().includes(q) || entry.keywords.toLowerCase().includes(q),
    );
  }, [searchQuery]);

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
        <div className="app-no-drag relative w-64 max-w-[45vw]">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSearchQuery('');
              if (e.key === 'Enter' && searchHits.length > 0) {
                onSectionChange(searchHits[0].section);
                setSearchQuery('');
              }
            }}
            placeholder="ابحث في الإعدادات (اكتب مباشرة)…"
            aria-label="ابحث في الإعدادات"
            className="h-8 w-full rounded-lg border border-border/70 bg-card ps-8 pe-7 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="مسح بحث الإعدادات"
              onClick={() => setSearchQuery('')}
              className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          )}
          {searchQuery.trim() && (
            <div
              role="listbox"
              aria-label="نتائج بحث الإعدادات"
              className="absolute end-0 top-full z-30 mt-1 w-full rounded-xl border border-border bg-card p-1.5 shadow-lg"
            >
              {searchHits.length === 0 ? (
                <p className="px-2.5 py-2 text-[12px] text-muted-foreground">لا توجد إعدادات مطابقة لـ «{searchQuery}»</p>
              ) : (
                searchHits.map((hit) => (
                  <button
                    key={hit.section}
                    type="button"
                    role="option"
                    onClick={() => {
                      onSectionChange(hit.section);
                      setSearchQuery('');
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-start text-[12.5px] text-foreground hover:bg-surface-hover cursor-pointer"
                  >
                    <span className="truncate">{hit.title}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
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
              <div className="space-y-1">
                <div className="space-y-2 border-b border-border/60 py-3">
                  <span className="block text-sm font-medium text-foreground">الثيم</span>
                  <ThemeThumbnails
                    value={app.settings.theme}
                    onChange={(next) => void app.updateSettings({ theme: next })}
                  />
                </div>

                <div className="space-y-2 border-b border-border/60 py-3">
                  <span className="block text-sm font-medium text-foreground">كثافة القائمة الجانبية</span>
                  <SidebarDensityThumbnails
                    value={app.settings.sidebarDensity ?? 'default'}
                    onChange={(next) => void app.updateSettings({ sidebarDensity: next })}
                  />
                </div>

                <div className="space-y-2 border-b border-border/60 py-3">
                  <span className="block text-sm font-medium text-foreground">وضع الواجهة</span>
                  <LayoutModeThumbnails
                    value={app.settings.layoutMode ?? 'pro'}
                    onChange={(next) => void app.updateSettings({ layoutMode: next })}
                  />
                </div>

                <Row label="حجم خط المحادثة">
                  <span className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min={90}
                      max={125}
                      step={5}
                      aria-label="حجم خط المحادثة"
                      value={app.settings.chatTextScale ?? 100}
                      onChange={(e) => void app.updateSettings({ chatTextScale: Number(e.target.value) })}
                      className="w-32 accent-petrol cursor-pointer"
                    />
                    <span className="w-10 text-end font-mono text-[12px] tabular-nums text-muted-foreground">
                      {app.settings.chatTextScale ?? 100}%
                    </span>
                  </span>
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
                            'instant-hover inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px] cursor-pointer',
                            active
                              ? 'border-petrol bg-petrol-tint font-medium text-foreground'
                              : 'border-border/70 bg-frame-stage text-muted-foreground hover:text-foreground',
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

                <Row label="إضاءة ناعمة على إطار النافذة">
                  <Switch
                    ariaLabel="إضاءة ناعمة على إطار النافذة"
                    checked={app.settings.surfaceGrain !== false}
                    onCheckedChange={(checked) => void app.updateSettings({ surfaceGrain: checked })}
                  />
                </Row>

                <Row label="شفافية زجاج ويندوز 11 (Acrylic)">
                  <Switch
                    ariaLabel="شفافية زجاج ويندوز 11"
                    checked={Boolean(app.settings.windowGlass)}
                    onCheckedChange={(checked) => void app.updateSettings({ windowGlass: checked })}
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

                {onOpenPersonalize && (
                  <Row label="معالج التخصيص والجولة السريعة">
                    <Button size="sm" variant="outline" onClick={onOpenPersonalize}>
                      <Sparkles className="size-3.5" />
                      اجعله بطريقتك
                    </Button>
                  </Row>
                )}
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
                <Row label="اختصار النافذة العائمة">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <ShortcutRecorder
                      value={app.settings.globalShortcut}
                      onSave={(acc) => {
                        setShortcut(acc);
                        void app.updateSettings({ globalShortcut: acc });
                      }}
                    />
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
                      className="h-8 w-36 rounded-md border border-border/70 bg-surface-subtle px-2 font-mono text-[12px] text-foreground focus:border-ring focus:outline-none"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 px-2.5 text-[12.5px]"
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

            {section === 'devices' && <DevicesBridgeSection app={app} />}

            {section === 'memory' && <MemoryContextSection app={app} />}

            {section === 'vault' && <VaultSettingsSection />}

            {section === 'capabilities' && <CapabilitiesSection />}

            {section === 'backup' && <BackupSettingsSection app={app} />}

            {section === 'usage' && <UsageBudgetSection app={app} />}

            {section === 'webhooks' && <WebhooksSettingsSection app={app} />}

            {section === 'voice' && <VoiceSettingsSection app={app} />}

            {section === 'workspace' && <WorkspaceFolderSection app={app} />}

            {section === 'local-servers' && <LocalServersSection app={app} />}

            {section === 'connections' && <ConnectionsPanel serverUrl={app.serverUrl} />}

            {section === 'doctor' && <SystemDoctorSection />}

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
