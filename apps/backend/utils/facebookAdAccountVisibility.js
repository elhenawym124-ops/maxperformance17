/**
 * One Meta login can reach the ad accounts of several clients, and connecting it saves them all.
 * A hidden account is one the company chose to keep out: it stays saved, so that reconnecting
 * the login does not bring it back.
 */
function readSettings(settings) {
  if (settings && typeof settings === "object") return settings;
  try {
    return JSON.parse(settings) || {};
  } catch {
    return {};
  }
}

const isHiddenAdAccount = (account) => readSettings(account?.settings).hidden === true;

const withAdAccountVisibility = (settings, hidden) => {
  const next = { ...readSettings(settings) };
  if (hidden) next.hidden = true;
  else delete next.hidden;
  return JSON.stringify(next);
};

module.exports = { readSettings, isHiddenAdAccount, withAdAccountVisibility };
