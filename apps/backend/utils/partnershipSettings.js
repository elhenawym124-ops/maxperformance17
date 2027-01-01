/**
 * The parts of a company's settings that record an agreement with another company. They change only
 * through the partnership flow, never by sending settings back from a form.
 */
const PARTNERSHIP_KEYS = ['agencyData', 'managedByAgency', 'agencyPartnershipRequests'];

const keepPartnershipSettings = (incoming, stored) => {
  const next = { ...incoming };
  for (const key of PARTNERSHIP_KEYS) {
    delete next[key];
    if (stored && stored[key] !== undefined) next[key] = stored[key];
  }
  return next;
};

module.exports = { keepPartnershipSettings };
