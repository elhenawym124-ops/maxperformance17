import { useEffect, useState } from 'react';
import type { SessionUser } from '../shared/types';
import { hasEducationApp } from './api';
import { TitleBar } from './components/TitleBar';
import { ToastHost } from './components/ToastHost';
import { Shell } from './components/Shell';
import { LoginPage } from './pages/LoginPage';
import { NotInstalledPage } from './pages/NotInstalledPage';

export default function App() {
  const [stage, setStage] = useState<'loading' | 'login' | 'ready'>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const state = await window.maxpOps?.getAuthState();
        if (state?.isLoggedIn && state.user) {
          setUser(state.user);
          setStage('ready');
        } else {
          setStage('login');
        }
      } catch {
        setStage('login');
      }
    })();
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setNotice('انتهت الجلسة — سجّل الدخول مرة أخرى');
      setStage('login');
    };
    window.addEventListener('maxp:unauthorized', onUnauthorized);
    return () => window.removeEventListener('maxp:unauthorized', onUnauthorized);
  }, []);

  const handleLogin = async (email: string, password: string, serverUrl: string) => {
    const bridge = window.maxpOps;
    if (!bridge) return { success: false, error: 'جسر التطبيق غير متاح' };
    const res = await bridge.login({ email, password, serverUrl });
    if (res.success && res.user) {
      setUser(res.user);
      setNotice('');
      setStage('ready');
    }
    return res;
  };

  const handleLogout = async () => {
    await window.maxpOps?.logout();
    setUser(null);
    setNotice('');
    setStage('login');
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-canvas text-ink">
      <TitleBar companyName={stage === 'ready' && user ? user.company?.name : undefined} />
      <div className="min-h-0 flex-1">
        {stage === 'loading' && (
          <div className="grid h-full place-items-center">
            <div className="flex flex-col items-center gap-3">
              <span className="h-7 w-7 animate-spin rounded-full border-2 border-petrol/20 border-t-petrol" />
              <span className="text-[11px] text-muted">جارٍ التهيئة…</span>
            </div>
          </div>
        )}
        {stage === 'login' && <LoginPage onLogin={handleLogin} notice={notice} />}
        {stage === 'ready' &&
          user &&
          (hasEducationApp(user) ? (
            <Shell user={user} onLogout={handleLogout} />
          ) : (
            <NotInstalledPage user={user} onLogout={handleLogout} />
          ))}
      </div>
      <ToastHost />
    </div>
  );
}
