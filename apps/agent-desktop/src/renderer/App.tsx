import React, { useEffect, useRef, useState } from 'react';
import { Toaster } from 'sonner';
import type { BrowserOtpRequest } from '@shared/contract';
import { useAppState } from '@/hooks/useAppState';
import { useUpdater } from '@/hooks/useUpdater';
import { bridge } from '@/lib/desktopTransport';
import { shouldShowWhatsNew } from '@/lib/releaseNotes';
import { applyAccentAndTint, applyChatTextScale, applySurfacePrefs, applyTheme, resolveTheme, watchSystemTheme } from '@/lib/theme';
import type { ThemeMode } from '@/lib/theme';
import { LoginPage } from '@/pages/LoginPage';
import { WorkspacePage } from '@/pages/WorkspacePage';
import { MakeItYoursModal } from '@/components/shell/MakeItYoursModal';
import { OtpPromptDialog } from '@/components/shell/OtpPromptDialog';
import { ShellHeader } from '@/components/shell/ShellHeader';
import { WhatsNewDialog } from '@/components/shell/WhatsNewDialog';

/** Boot → login → workspace. Owns theme, the updater, and the what's-new dialog. */
export default function App() {
  const app = useAppState();
  const updater = useUpdater();
  const [theme, setTheme] = useState<ThemeMode>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [personalizeOpen, setPersonalizeOpen] = useState(false);
  const [otpRequest, setOtpRequest] = useState<BrowserOtpRequest | null>(null);
  const autoShownVersionRef = useRef<string | null>(null);
  const autoShownOnboardRef = useRef(false);

  useEffect(() => {
    const off = bridge().browser?.onOtpRequested?.((req) => setOtpRequest(req));
    return () => off?.();
  }, []);

  useEffect(() => {
    if (app.status !== 'loggedIn' || !app.version) return;
    // Brand-new installation: offer the 2-step "Make It Yours" personalizer once instead of a release changelog.
    if (!app.settings.lastSeenVersion && app.settings.onboardingCompleted === false && !autoShownOnboardRef.current) {
      autoShownOnboardRef.current = true;
      setPersonalizeOpen(true);
      void app.updateSettings({ lastSeenVersion: app.version });
      return;
    }
    if (autoShownVersionRef.current === app.version) return;
    if (shouldShowWhatsNew(app.version, app.settings.lastSeenVersion)) {
      autoShownVersionRef.current = app.version;
      setWhatsNewOpen(true);
    }
  }, [app.status, app.version, app.settings.lastSeenVersion, app.settings.onboardingCompleted]);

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
    if (app.status === 'booting') return;
    applyAccentAndTint({
      accentColor: app.settings.accentColor,
      companyPrimary: app.branding?.primaryColor,
      tintedCanvas: app.settings.tintedCanvas,
    });
    applyChatTextScale(app.settings.chatTextScale);
    applySurfacePrefs({
      windowGlass: app.settings.windowGlass,
      surfaceGrain: app.settings.surfaceGrain,
    });
  }, [
    app.status,
    app.settings.accentColor,
    app.settings.tintedCanvas,
    app.settings.chatTextScale,
    app.settings.windowGlass,
    app.settings.surfaceGrain,
    app.branding?.primaryColor,
  ]);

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
            updater={updater}
            onOpenWhatsNew={() => setWhatsNewOpen(true)}
            onOpenPersonalize={() => setPersonalizeOpen(true)}
          />
        </div>
      )}

      <MakeItYoursModal
        open={personalizeOpen}
        settings={app.settings}
        onUpdateSettings={app.updateSettings}
        onClose={() => setPersonalizeOpen(false)}
      />
      <WhatsNewDialog open={whatsNewOpen} version={app.version} onClose={handleCloseWhatsNew} />
      <OtpPromptDialog
        request={otpRequest}
        onSubmit={(requestId, code) => {
          setOtpRequest(null);
          void bridge().browser?.submitOtp?.(requestId, code);
        }}
      />
    </>
  );
}
