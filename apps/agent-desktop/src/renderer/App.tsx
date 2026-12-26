import React, { useEffect, useRef, useState } from 'react';
import { toast, Toaster } from 'sonner';
import { useAppState } from '@/hooks/useAppState';
import { useUpdater } from '@/hooks/useUpdater';
import { shouldShowWhatsNew } from '@/lib/releaseNotes';
import { applyTheme, resolveTheme, watchSystemTheme } from '@/lib/theme';
import type { ThemeMode } from '@/lib/theme';
import { LoginPage } from '@/pages/LoginPage';
import { WorkspacePage } from '@/pages/WorkspacePage';
import { SettingsDialog } from '@/components/shell/SettingsDialog';
import { ShellHeader } from '@/components/shell/ShellHeader';
import { WhatsNewDialog } from '@/components/shell/WhatsNewDialog';

/** Boot → login → workspace. Owns theme, global shortcuts and the settings dialog. */
export default function App() {
  const app = useAppState();
  const updater = useUpdater();
  const [theme, setTheme] = useState<ThemeMode>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const autoShownVersionRef = useRef<string | null>(null);

  useEffect(() => {
    if (app.status !== 'loggedIn' || !app.version) return;
    if (autoShownVersionRef.current === app.version) return;
    if (shouldShowWhatsNew(app.version, app.settings.lastSeenVersion)) {
      autoShownVersionRef.current = app.version;
      setWhatsNewOpen(true);
    }
  }, [app.status, app.version, app.settings.lastSeenVersion]);

  const handleCloseWhatsNew = () => {
    setWhatsNewOpen(false);
    if (app.version && app.settings.lastSeenVersion !== app.version) {
      void app.updateSettings({ lastSeenVersion: app.version });
    }
  };

  useEffect(() => {
    // Until the settings arrive, the page keeps the theme the window was opened with.
    if (app.status === 'booting') return;
    const mode = resolveTheme(app.settings.theme);
    applyTheme(mode);
    setTheme(mode);
    return watchSystemTheme(app.settings.theme, (next) => {
      applyTheme(next);
      setTheme(next);
    });
  }, [app.status, app.settings.theme]);

  useEffect(() => {
    const shortcut = app.settings.globalShortcut;
    const key = `agent-studio:shortcut-taken:${shortcut}`;
    if (app.status !== 'loggedIn' || app.shortcutActive || localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    toast.warning(`الاختصار ${shortcut} محجوز لبرنامج آخر`, {
      duration: 12_000,
      action: { label: 'تغييره', onClick: () => setSettingsOpen(true) },
    });
  }, [app.status, app.shortcutActive, app.settings.globalShortcut]);

  useEffect(() => {
    document.title = app.branding?.name ? `${app.branding.name} — MaxP Agent Studio` : 'MaxP Agent Studio';
  }, [app.branding]);

  return (
    <>
      <Toaster position="top-center" offset={56} theme={theme} />

      {app.status === 'booting' && (
        <div className="flex h-full flex-col bg-canvas">
          <ShellHeader />
          <p role="status" className="m-auto text-sm text-muted-foreground">
            جارٍ التحميل…
          </p>
        </div>
      )}

      {app.status === 'loggedOut' && (
        <LoginPage serverUrl={app.serverUrl} expired={app.expired} onLogin={app.login} />
      )}

      {app.status === 'loggedIn' && (
        // Nothing may be sent while the company changes; then the whole page starts again in the new one.
        <div className="h-full" aria-busy={app.switching} {...(app.switching && { inert: '' })}>
          <WorkspacePage
            key={app.user?.companyId}
            app={app}
            paletteOpen={paletteOpen}
            onPaletteOpenChange={setPaletteOpen}
            onOpenSettings={() => setSettingsOpen(true)}
            updateVersion={updater.stage === 'downloaded' ? updater.version : undefined}
            onInstallUpdate={updater.install}
          />
        </div>
      )}

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        app={app}
        updater={updater}
        onOpenWhatsNew={() => setWhatsNewOpen(true)}
      />
      <WhatsNewDialog open={whatsNewOpen} version={app.version} onClose={handleCloseWhatsNew} />
    </>
  );
}
