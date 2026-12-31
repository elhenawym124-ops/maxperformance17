// Allowlist for the renderer→main education API proxy. Everything else is rejected.

const ALLOWED_PREFIXES = [
  '/api/v1/education/sessions',
  '/api/v1/education/groups',
  '/api/v1/education/students',
  '/api/v1/education/finance',
  '/api/v1/education/enrollments',
  '/api/v1/education/teachers',
  '/api/v1/education/demo-day',
  '/api/v1/education/packages',
];

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

export function isAllowedApiRequest(method: unknown, rawPath: unknown): boolean {
  if (typeof method !== 'string' || typeof rawPath !== 'string') return false;
  if (!ALLOWED_METHODS.has(method.toUpperCase())) return false;
  if (rawPath.length > 300) return false;
  if (!/^\/api\/v1\/[A-Za-z0-9\-_/]+$/.test(rawPath)) return false;
  if (rawPath.includes('//') || rawPath.includes('..')) return false;
  const normalized = rawPath.replace(/\/+$/, '');
  const allowed = ALLOWED_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`));
  if (!allowed) return false;
  // Teachers are read-only from the desktop app (substitute picker); editing happens in education-app.
  if (normalized === '/api/v1/education/teachers' || normalized.startsWith('/api/v1/education/teachers/')) {
    return method.toUpperCase() === 'GET';
  }
  // Demo-day follow-up is read-only; the only write allowed is converting one attendee into a student.
  if (normalized === '/api/v1/education/demo-day' || normalized.startsWith('/api/v1/education/demo-day/')) {
    const verb = method.toUpperCase();
    if (verb === 'GET') return true;
    return verb === 'POST' && /^\/api\/v1\/education\/demo-day\/attendees\/[A-Za-z0-9_-]+\/convert$/.test(normalized);
  }
  if (normalized === '/api/v1/education/packages' || normalized.startsWith('/api/v1/education/packages/')) {
    return method.toUpperCase() === 'GET';
  }
  return true;
}
