/**
 * What may leave the server from a ShippingCompany row.
 *
 * The row holds the carrier credentials twice: in the apiKey column and inside the
 * settings JSON. Code that calls the carrier needs the full row; responses never do.
 */

const { parseSettings, redactHashtagCompany } = require('../hashtag/hashtagCredentials');
const { redactMegaCompany } = require('../mega/megaCredentials');
const { describeAccount } = require('../turbo/turboAccounts');

/** For queries whose result goes to the client: the secrets never leave the database. */
const PUBLIC_SHIPPING_COMPANY_SELECT = Object.freeze({
  id: true,
  name: true,
  slug: true,
  providerKey: true,
  integrationMode: true,
  phone: true,
  website: true,
});

// Matched by name so a secret added to settings later is hidden by default.
// webhookApiKeyName is only the name of the HTTP header.
const isSecretKey = (key) =>
  key !== 'webhookApiKeyName' && /password|secret|token|api_?key/i.test(key);

/** For screens that need the carrier's settings: the row without its secrets. */
const redactShippingCompany = (company) => {
  if (!company) return company;
  const row = redactMegaCompany(redactHashtagCompany(company));
  const settings = parseSettings(row.settings);
  return {
    ...row,
    ...describeAccount(row),
    apiKey: null,
    settings: row.settings
      ? JSON.stringify(settings, (key, value) => (isSecretKey(key) ? undefined : value))
      : row.settings,
    hasApiCredentials:
      row.hasApiCredentials ??
      Boolean(row.apiKey || settings.apiKey || settings.password || settings.apiPassword),
  };
};

/**
 * The browser never receives the stored secrets, so a missing or blank one in a save
 * means "unchanged". Returns the settings JSON to store.
 */
const keepStoredSecrets = (incomingSettings, storedSettings) => {
  const settings = parseSettings(incomingSettings);
  for (const [key, value] of Object.entries(parseSettings(storedSettings))) {
    // LG's cached login belongs to the credentials it was issued for; let it log in again.
    if (key === 'cachedToken' || !isSecretKey(key)) continue;
    if (!String(settings[key] ?? '').trim()) settings[key] = value;
  }
  return JSON.stringify(settings);
};

module.exports = { PUBLIC_SHIPPING_COMPANY_SELECT, redactShippingCompany, keepStoredSecrets };
