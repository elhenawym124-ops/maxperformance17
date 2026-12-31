import { useState, type FormEvent } from 'react';
import { GraduationCap } from 'lucide-react';
import { Banner } from '../components/Banner';
import { Spinner } from '../components/Spinner';

export function LoginPage({
  onLogin,
  notice,
}: {
  onLogin: (email: string, password: string, serverUrl: string) => Promise<{ success: boolean; error?: string }>;
  notice?: string;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [serverUrl, setServerUrl] = useState('https://maxp.online');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    setError('');
    try {
      const res = await onLogin(email.trim(), password, serverUrl.trim() || 'https://maxp.online');
      if (!res.success) setError(res.error || 'بيانات الدخول غير صحيحة');
    } catch (err: any) {
      setError(err?.message || 'تعذر الاتصال بالسيرفر');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid h-full place-items-center bg-canvas p-6">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        <div className="bg-petrol px-5 py-5 text-white">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10">
              <GraduationCap size={18} />
            </span>
            <div>
              <h1 className="text-sm font-bold">MaxP Education Ops</h1>
              <p className="text-[11px] text-white/60">أوبريشن المركز التعليمي</p>
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void submit(e)} className="p-5">
          {notice && <div className="mb-3"><Banner tone="info">{notice}</Banner></div>}
          {error && <div className="mb-3"><Banner tone="danger">{error}</Banner></div>}

          <label className="label" htmlFor="login-email">البريد الإلكتروني</label>
          <input
            id="login-email"
            type="email"
            className="input mb-3 w-full py-2.5 text-[13px]"
            dir="ltr"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
            required
          />

          <label className="label" htmlFor="login-password">كلمة المرور</label>
          <input
            id="login-password"
            type="password"
            className="input w-full py-2.5 text-[13px]"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <button type="submit" disabled={loading} className="btn btn-primary mt-4 w-full py-2.5">
            {loading ? (<><Spinner /> جارٍ تسجيل الدخول…</>) : 'تسجيل الدخول'}
          </button>

          <details className="mt-4 text-[11px] text-muted">
            <summary className="cursor-pointer select-none">السيرفر</summary>
            <input
              className="input mt-2 w-full font-mono text-[11px]"
              dir="ltr"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
            />
          </details>
        </form>
      </div>
    </div>
  );
}
