import React, { useState } from 'react';
import { ChevronDown, ExternalLink, LogIn } from 'lucide-react';
import type { LoginPayload, LoginResult } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';
import { CompanyMark } from '@/components/shell/CompanyMark';
import { ShellHeader } from '@/components/shell/ShellHeader';

export interface LoginPageProps {
  serverUrl: string;
  /** The previous session was ended by the server (refresh token rejected). */
  expired: boolean;
  onLogin: (payload: LoginPayload) => Promise<LoginResult>;
}

const REASON_MESSAGES: Record<string, string> = {
  NETWORK: 'تعذر الاتصال بالخادم. تأكد من الإنترنت أو من عنوان الخادم.',
  DEVICE_BLOCKED: 'هذا الجهاز محظور على منصتك. تواصل مع مسؤول الشركة.',
};

export const LoginPage: React.FC<LoginPageProps> = ({ serverUrl, expired, onLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [customServer, setCustomServer] = useState(serverUrl !== 'https://maxp.online');
  const [url, setUrl] = useState(serverUrl);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const platformUrl = (customServer ? url.trim() : 'https://maxp.online').replace(/\/+$/, '');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onLogin({ email, password, serverUrl: customServer ? url.trim() : 'https://maxp.online' });
      if (!result.success) setError(REASON_MESSAGES[result.reason || ''] || result.error || 'تعذر تسجيل الدخول');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-canvas">
      <ShellHeader />
      <div className="m-auto w-full max-w-sm overflow-y-auto p-6">
        <div className="mb-5 flex items-center gap-2.5">
          <CompanyMark name="MaxP" logo={null} className="size-11" />
          <div>
            <h1 className="text-lg font-semibold leading-tight text-foreground">MaxP Agent Studio</h1>
            <p className="text-[13px] text-muted-foreground">وكلاء شركتك على سطح المكتب</p>
          </div>
        </div>

        <form
          onSubmit={(event) => void submit(event)}
          className="rounded-xl border border-border/70 bg-card p-5"
          aria-label="تسجيل الدخول"
        >
          {expired && (
            <p role="status" className="mb-3 rounded-md border border-border/70 bg-muted/40 px-3 py-2 text-[13px] text-muted-foreground">
              انتهت الجلسة السابقة. سجّل الدخول مرة أخرى للمتابعة.
            </p>
          )}
          {error && (
            <p role="alert" className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
              {error}
            </p>
          )}

          <label className="mb-3 block">
            <span className="mb-1 block text-[13px] font-medium text-foreground">البريد الإلكتروني</span>
            <input
              type="email"
              required
              autoComplete="username"
              autoFocus
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              dir="ltr"
              className="h-10 w-full rounded-lg border border-input bg-surface-subtle px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            />
          </label>

          <label className="mb-3 block">
            <span className="mb-1 block text-[13px] font-medium text-foreground">كلمة المرور</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              dir="ltr"
              className="h-10 w-full rounded-lg border border-input bg-surface-subtle px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            />
          </label>

          <button
            type="button"
            onClick={() => setCustomServer((value) => !value)}
            aria-expanded={customServer}
            className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground cursor-pointer hover:text-foreground"
          >
            <ChevronDown className="size-3.5 transition-transform" style={{ transform: customServer ? 'rotate(180deg)' : undefined }} />
            خادم مخصص
          </button>
          {customServer && (
            <label className="mb-3 block">
              <span className="mb-1 block text-[13px] font-medium text-foreground">عنوان الخادم</span>
              <input
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                dir="ltr"
                placeholder="https://maxp.online"
                className="h-10 w-full rounded-lg border border-input bg-surface-subtle px-3 font-mono text-[13px] text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </label>
          )}

          <Button type="submit" className="h-10 w-full text-sm" disabled={busy || !email || !password}>
            <LogIn className="size-4" />
            {busy ? 'جارٍ الدخول…' : 'تسجيل الدخول'}
          </Button>

          <button
            type="button"
            onClick={() => void bridge().os.openExternal(platformUrl)}
            className="mt-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground cursor-pointer hover:text-foreground"
          >
            <ExternalLink className="size-3.5" />
            فتح المنصة في المتصفح
          </button>
        </form>
      </div>
    </div>
  );
};
