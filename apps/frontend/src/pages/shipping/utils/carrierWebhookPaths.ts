/**
 * مسار الويب هوك الصحيح لكل شركة شحن.
 * كان في السابق مسارين فقط (Turbo أو /api/v1/shipments/webhook) — وده راوتر Turbo
 * نفسه، فكانت نسخة رابط LG أو هاشتاج أو بوسطة من الشاشة تُرسل للشركة الغلط.
 */
export const CARRIER_WEBHOOK_PATHS: Record<string, string> = {
  TURBO: '/api/v1/turbo-webhook/webhook',
  BOSTA: '/api/v1/bosta-webhook/webhook',
  HASHTAG: '/api/v1/hashtag-webhook/webhook',
  LG_EXPRESS: '/api/v1/lg/webhook',
};

export const getCarrierWebhookPath = (providerKey?: string | null): string | null => {
  const key = String(providerKey || '').toUpperCase().trim();
  return CARRIER_WEBHOOK_PATHS[key] || null;
};
