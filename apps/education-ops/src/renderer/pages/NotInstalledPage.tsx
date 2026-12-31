import { Lock } from 'lucide-react';
import type { SessionUser } from '../../shared/types';

export function NotInstalledPage({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  const installed = (user.company?.installedApps || []).find((a) => a.slug === 'education-app');
  const trialExpired = String(installed?.status || '').toUpperCase() === 'TRIAL';
  const company = user.company?.name || '';
  return (
    <main className="grid h-full place-items-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-accent-tint text-accent-ink">
            <Lock size={20} />
          </span>
          <h1 className="mt-3 text-base font-bold">نظام إدارة المراكز التعليمية غير مفعّل</h1>
          <p className="mt-1.5 text-xs leading-6 text-muted">
            {installed ? (
              trialExpired ? (
                <>
                  انتهت الفترة التجريبية لتطبيق <span className="font-mono text-[11px]">education-app</span> لشركة {company}.
                  فعّل الاشتراك من متجر تطبيقات MaxP ثم سجّل الدخول مرة أخرى.
                </>
              ) : (
                <>
                  انتهى تفعيل تطبيق <span className="font-mono text-[11px]">education-app</span> لشركة {company}.
                  جدّده من متجر تطبيقات MaxP ثم سجّل الدخول مرة أخرى.
                </>
              )
            ) : (
              <>
                شركة {company} غير مشتركة في تطبيق <span className="font-mono text-[11px]">education-app</span>.
                فعّله من متجر تطبيقات MaxP ثم سجّل الدخول مرة أخرى.
              </>
            )}
          </p>
          <button type="button" className="btn btn-outline mt-4" onClick={onLogout}>تسجيل الخروج</button>
      </div>
    </main>
  );
}
