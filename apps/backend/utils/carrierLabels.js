const CARRIER_LABELS = Object.freeze({
  TURBO: 'Turbo',
  BOSTA: 'Bosta',
  BOSTA_DEMO: 'Bosta Demo',
  QP_EXPRESS: 'QP Express',
  HASHTAG: 'Hashtag Express',
  MEGA: 'Mega',
  LG_EXPRESS: 'LG Express',
  MAXP_NETWORK: 'MaxP Network',
  MYLERZ_DEMO: 'Mylerz Demo',
  ARAMEX_DEMO: 'Aramex Demo',
  MANUAL: 'يدوي',
});

function getCarrierLabel(providerKey, fallback = null) {
  const key = String(providerKey || '').trim().toUpperCase();
  if (key) {
    if (CARRIER_LABELS[key]) return CARRIER_LABELS[key];
    const demo = key.replace(/_DEMO$/, '');
    if (CARRIER_LABELS[demo]) return `${CARRIER_LABELS[demo]} (تجريبي)`;
  }
  return fallback ? String(fallback) : 'شركة شحن';
}

module.exports = { CARRIER_LABELS, getCarrierLabel };
