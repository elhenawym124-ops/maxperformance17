import { useCallback, useEffect, useState } from 'react';
import type { AuthState, Bootstrap, Shift } from '../shared/contract';
import { call, messageOf } from './lib/bridge';
import { LoginPage } from './components/LoginPage';
import { SetupPage } from './components/SetupPage';
import { OpenShiftPage } from './components/OpenShiftPage';
import { CafePage } from './components/CafePage';
import { SalePage } from './components/SalePage';
import { Button, Dialog, ErrorText } from './components/ui';

export function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [expired, setExpired] = useState(false);
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [shift, setShift] = useState<Shift | null>(null);
  const [error, setError] = useState('');
  const [refusal, setRefusal] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const state = await call(window.cashier.authState());
      if (state.isLoggedIn) {
        const next = await call(window.cashier.bootstrap());
        setShift(next.register ? await call(window.cashier.currentShift()) : null);
        setBoot(next);
      } else setBoot(null);
      setAuth(state);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
    return window.cashier.onSignedOut(() => {
      setExpired(true);
      void load();
    });
  }, [load]);

  const logout = async () => {
    try {
      await call(window.cashier.logout());
    } catch (err) {
      return setRefusal(messageOf(err));
    }
    setExpired(false);
    await load();
  };

  const register = boot?.register;
  const Page = boot?.mode === 'CAFE' ? CafePage : SalePage;
  return (
    <div className="flex h-full">
      {error ? (
        <div className="m-auto w-full max-w-sm space-y-4">
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => void load()}>إعادة المحاولة</Button>
            <Button variant="outline" onClick={() => void logout()}>خروج</Button>
          </div>
        </div>
      ) : !auth ? null : !auth.isLoggedIn || !boot || !auth.user ? (
        <LoginPage serverUrl={auth.serverUrl} expired={expired} onDone={() => void load()} />
      ) : !register ? (
        <SetupPage boot={boot} onChanged={load} onLogout={() => void logout()} />
      ) : !shift ? (
        <OpenShiftPage boot={boot} register={register} onOpened={setShift} onLogout={() => void logout()}
          onChangeRegister={async () => {
            await call(window.cashier.saveDevice({ registerId: null }));
            await load();
          }} />
      ) : (
        <Page key={shift.id} boot={{ ...boot, register }} user={auth.user} serverUrl={auth.serverUrl} shift={shift}
          onSettings={(settings) => setBoot({ ...boot, settings })} onShiftClosed={() => setShift(null)} onReload={load}
          onLogout={() => void logout()} />
      )}
      {refusal && (
        <Dialog title="خروج" onClose={() => setRefusal('')}>
          <p className="mb-4 text-sm">{refusal}</p>
          <Button className="w-full" autoFocus onClick={() => setRefusal('')}>تمام</Button>
        </Dialog>
      )}
    </div>
  );
}
