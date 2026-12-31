import type { ApiRequest, ApiResult, SessionUser } from '../shared/types';

export async function apiRequest(
  method: ApiRequest['method'],
  path: string,
  params?: ApiRequest['params'],
  body?: unknown
): Promise<ApiResult> {
  const bridge = window.maxpOps;
  if (!bridge) return { ok: false, status: 0, error: 'جسر التطبيق غير متاح' };
  const res = await bridge.request({ method, path, params, body });
  if (res.status === 401) window.dispatchEvent(new Event('maxp:unauthorized'));
  return res;
}

export function hasPerm(user: SessionUser | null | undefined, permission: string): boolean {
  const perms = user?.permissions;
  if (!Array.isArray(perms)) return false;
  return perms.includes(permission) || perms.includes('*');
}

export function hasEducationApp(user: SessionUser): boolean {
  const c: any = user.company || {};
  const installed = Array.isArray(c.installedApps) ? c.installedApps : [];
  const entry = installed.find((a: any) => a?.slug === 'education-app');
  if (entry) {
    return (
      !entry.isExpired && ['ACTIVE', 'TRIAL'].includes(String(entry.status || '').toUpperCase())
    );
  }
  const slugs: string[] = [
    ...(Array.isArray(c.activeApps) ? c.activeApps : []),
    ...(Array.isArray(c.installedAppSlugs) ? c.installedAppSlugs : []),
  ];
  return slugs.includes('education-app');
}
