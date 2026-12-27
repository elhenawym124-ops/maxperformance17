import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { AppSettings, AuthUser, CompanyBranding, CompanyOption, LoginPayload, LoginResult } from '@shared/contract';
import { bridge } from '../lib/desktopTransport';

export type AppStatus = 'booting' | 'loggedOut' | 'loggedIn';

export interface AppState {
  status: AppStatus;
  user: AuthUser | null;
  serverUrl: string;
  settings: AppSettings;
  branding: CompanyBranding | null;
  /** Every company this user works in. */
  companies: CompanyOption[];
  switching: boolean;
  version: string;
  /** False when another program holds the quick question shortcut. */
  shortcutActive: boolean;
  /** Set when a dead refresh token ended the session, so the login screen can say why. */
  expired: boolean;
  login(payload: LoginPayload): Promise<LoginResult>;
  logout(): Promise<void>;
  switchCompany(companyId: string): Promise<void>;
  /** False when the change was refused; the reason has been shown. */
  updateSettings(patch: Partial<AppSettings>): Promise<boolean>;
}

/** Auth, settings and company branding for the whole renderer. */
export function useAppState(): AppState {
  const [status, setStatus] = useState<AppStatus>('booting');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [serverUrl, setServerUrl] = useState('https://maxp.online');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [branding, setBranding] = useState<CompanyBranding | null>(null);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [switching, setSwitching] = useState(false);
  const [version, setVersion] = useState('');
  const [expired, setExpired] = useState(false);
  const [shortcutActive, setShortcutActive] = useState(true);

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
      setCompanies([]);
      setExpired(true);
      setStatus('loggedOut');
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  const companyId = user?.companyId;
  useEffect(() => {
    if (status !== 'loggedIn') return;
    let alive = true;
    void bridge()
      .branding.get()
      .catch(() => null)
      .then((result) => alive && setBranding(result?.success ? result.branding : null));
    void bridge()
      .companies.list()
      .catch(() => null)
      .then((result) => alive && result?.success && setCompanies(result.companies));
    // Local servers are kept per company: the list on screen follows the open one.
    void bridge()
      .settings.get()
      .catch(() => null)
      .then((stored) => alive && stored && !('success' in stored) && setSettings(stored));
    return () => {
      alive = false;
    };
  }, [status, companyId]);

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
    setCompanies([]);
    setStatus('loggedOut');
  }, []);

  const switchCompany = useCallback(
    async (id: string) => {
      const target = companies.find((company) => company.id === id);
      if (!target || id === companyId) return;
      setSwitching(true);
      const notice = toast.loading(`جارٍ الانتقال إلى ${target.name}…`);
      const result = await bridge()
        .companies.switchTo(id)
        .catch(() => ({ success: false as const, error: 'تعذر التبديل إلى هذه الشركة' }));
      if (result.success) {
        setBranding(null);
        setUser(result.user);
        toast.success(`أنت الآن في ${target.name}`, { id: notice });
      } else toast.error(result.error, { id: notice });
      setSwitching(false);
    },
    [companies, companyId],
  );

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await bridge().settings.set(patch);
    if ('success' in next) {
      toast.error(next.error);
      return false;
    }
    setSettings(next);
    setShortcutActive(await bridge().app.isShortcutActive());
    return true;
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
    companies,
    switching,
    version,
    shortcutActive,
    expired,
    login,
    logout,
    switchCompany,
    updateSettings,
  };
}
