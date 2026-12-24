import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { AppSettings, AuthUser, CompanyBranding, LoginPayload, LoginResult } from '@shared/contract';
import { bridge } from '../lib/desktopTransport';

export type AppStatus = 'booting' | 'loggedOut' | 'loggedIn';

export interface AppState {
  status: AppStatus;
  user: AuthUser | null;
  serverUrl: string;
  settings: AppSettings;
  branding: CompanyBranding | null;
  version: string;
  /** False when another program holds the quick question shortcut. */
  shortcutActive: boolean;
  /** Set when a dead refresh token ended the session, so the login screen can say why. */
  expired: boolean;
  login(payload: LoginPayload): Promise<LoginResult>;
  logout(): Promise<void>;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;
  reloadBranding(): Promise<void>;
}

/** Auth, settings and company branding for the whole renderer. */
export function useAppState(): AppState {
  const [status, setStatus] = useState<AppStatus>('booting');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [serverUrl, setServerUrl] = useState('https://maxp.online');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [branding, setBranding] = useState<CompanyBranding | null>(null);
  const [version, setVersion] = useState('');
  const [expired, setExpired] = useState(false);
  const [shortcutActive, setShortcutActive] = useState(true);

  const reloadBranding = useCallback(async () => {
    try {
      const result = await bridge().branding.get();
      setBranding(result.success ? result.branding : null);
    } catch {
      setBranding(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const api = bridge();
      const [auth, stored, appVersion, shortcutOk] = await Promise.all([
        api.auth.getState(),
        api.settings.get(),
        api.app.getVersion(),
        api.app.isShortcutActive(),
      ]);
      if (!alive) return;
      setUser(auth.user);
      setServerUrl(auth.serverUrl);
      setSettings(stored);
      setVersion(appVersion);
      setShortcutActive(shortcutOk);
      setStatus(auth.isLoggedIn ? 'loggedIn' : 'loggedOut');
    })();
    const unsubscribe = bridge().auth.onExpired(() => {
      setUser(null);
      setBranding(null);
      setExpired(true);
      setStatus('loggedOut');
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (status !== 'loggedIn') return;
    void reloadBranding();
  }, [status, reloadBranding]);

  const login = useCallback(async (payload: LoginPayload) => {
    const result = await bridge().auth.login(payload);
    if (result.success && result.user) {
      setUser(result.user);
      setServerUrl(payload.serverUrl);
      setExpired(false);
      setStatus('loggedIn');
    }
    return result;
  }, []);

  const logout = useCallback(async () => {
    await bridge().auth.logout();
    setUser(null);
    setBranding(null);
    setStatus('loggedOut');
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await bridge().settings.set(patch);
    if ('success' in next) {
      toast.error(next.error);
      return;
    }
    setSettings(next);
    setShortcutActive(await bridge().app.isShortcutActive());
  }, []);

  return {
    status,
    user,
    serverUrl,
    settings: settings ?? {
      minimizeToTray: true,
      launchAtLogin: false,
      notificationsEnabled: true,
      theme: 'system',
      globalShortcut: 'Alt+Space',
    },
    branding,
    version,
    shortcutActive,
    expired,
    login,
    logout,
    updateSettings,
    reloadBranding,
  };
}
