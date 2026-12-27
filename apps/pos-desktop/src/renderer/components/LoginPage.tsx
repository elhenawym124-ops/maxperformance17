import { useState, type FormEvent } from 'react';
import { call, messageOf } from '../lib/bridge';
import { UpdateButton } from './UpdateButton';
import { Button, ErrorText, Field } from './ui';

const DEFAULT_SERVER = 'https://maxp.online';

export function LoginPage({ serverUrl, expired, onDone }: { serverUrl: string; expired: boolean; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [server, setServer] = useState(serverUrl);
  const [showServer, setShowServer] = useState(serverUrl !== DEFAULT_SERVER);
  const [error, setError] = useState(expired ? 'انتهت الجلسة، سجّل الدخول تاني' : '');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await call(window.cashier.login({ email, password, serverUrl: showServer ? server : DEFAULT_SERVER }));
      onDone();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="m-auto w-full max-w-sm space-y-4 rounded-xl border bg-card p-6">
      <h1 className="text-lg font-semibold">MaxP Cashier</h1>
      <ErrorText>{error}</ErrorText>
      <Field label="البريد الإلكتروني" type="email" dir="ltr" required autoFocus autoComplete="username"
        value={email} onChange={(event) => setEmail(event.target.value)} />
      <Field label="كلمة المرور" type="password" dir="ltr" required autoComplete="current-password"
        value={password} onChange={(event) => setPassword(event.target.value)} />
      {showServer
        ? <Field label="عنوان السيرفر" type="url" dir="ltr" required value={server} onChange={(event) => setServer(event.target.value)} />
        : <button type="button" className="text-[13px] text-muted-foreground hover:text-foreground" onClick={() => setShowServer(true)}>سيرفر مخصص</button>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? 'جارٍ الدخول…' : 'تسجيل الدخول'}</Button>
      <UpdateButton />
    </form>
  );
}
