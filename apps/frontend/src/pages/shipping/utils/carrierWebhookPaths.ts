/**
 * مسار الويب هوك الصحيح لكل شركة شحن.
 * كان في السابق مسارين فقط (Turbo أو /api/v1/shipments/webhook) — وده راوتر Turbo
 * نفسه، فكانت نسخة رابط LG أو هاشتاج أو بوسطة من الشاشة تُرسل للشركة الغلط.
 */
export const CARRIER_WEBHOOK_PATHS: Record<string, string> = {
  TURBO: '/api/v1/turbo-webhook/webhook',
  BOSTA: '/api/v1/bosta-webhook/webhook',
  HASHTAG: '/api/v1/hashtag-webhook/webhook',
  MEGA: '/api/v1/mega-webhook/webhook',
  LG_EXPRESS: '/api/v1/lg/webhook',
};

export const getCarrierWebhookPath = (
  providerKey?: string | null,
  companyId?: string | null
): string | null => {
  const key = String(providerKey || '').toUpperCase().trim();
  const basePath = CARRIER_WEBHOOK_PATHS[key] || null;
  if (!basePath) return null;
  // Mega webhook is tenant-scoped: order lookup is restricted to ?companyId=...
  if (key === 'MEGA' && companyId) {
    return `${basePath}?companyId=${encodeURIComponent(String(companyId))}`;
  }
  return basePath;
};
