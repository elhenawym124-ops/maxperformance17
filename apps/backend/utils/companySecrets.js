// Matched by name so a secret column added to Company later is hidden by default.
const SECRET_COLUMN = /password|secret|token|api_?key|app_?key/i;

/** A Company row without its integration keys, for responses. */
const withoutCompanySecrets = (company) =>
  company && Object.fromEntries(Object.entries(company).filter(([column]) => !SECRET_COLUMN.test(column)));

/** orderService loads order.company with the Turbo key to call the carrier; responses must not carry it. */
const withoutOrderCompanySecrets = (order) =>
  order?.company ? { ...order, company: withoutCompanySecrets(order.company) } : order;

module.exports = { withoutCompanySecrets, withoutOrderCompanySecrets };
