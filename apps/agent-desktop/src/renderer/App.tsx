import React, { useEffect, useState } from 'react';
import { toast, Toaster } from 'sonner';
import { useAppState } from '@/hooks/useAppState';
import { useUpdater } from '@/hooks/useUpdater';
import { applyTheme, resolveTheme, watchSystemTheme } from '@/lib/theme';
import type { ThemeMode } from '@/lib/theme';
import { LoginPage } from '@/pages/LoginPage';
import { WorkspacePage } from '@/pages/WorkspacePage';
import { SettingsDialog } from '@/components/shell/SettingsDialog';

/** Boot → login → workspace. Owns theme, global shortcuts and the settings dialog. */
export default function App() {
  const app = useAppState();
  const updater = useUpdater();
  const [theme, setTheme] = useState<ThemeMode>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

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

  useEffect(() => {
    if (app.status !== 'loggedIn') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [app.status]);

  return (
    <>
      <Toaster position="top-center" theme={theme} />

      {app.status === 'booting' && (
        <div className="flex h-full items-center justify-center bg-background" role="status" aria-label="جارٍ التحميل">
          <span className="text-sm text-muted-foreground">جارٍ التحميل…</span>
        </div>
      )}

      {app.status === 'loggedOut' && (
        <LoginPage serverUrl={app.serverUrl} expired={app.expired} onLogin={app.login} />
      )}

      {app.status === 'loggedIn' && (
        <WorkspacePage
          app={app}
          theme={theme}
          paletteOpen={paletteOpen}
          onPaletteOpen={() => setPaletteOpen(true)}
          onPaletteClose={() => setPaletteOpen(false)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} app={app} updater={updater} />
    </>
  );
}
