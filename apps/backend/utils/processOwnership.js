function getProcessInstanceId(env = process.env) {
  return env.NODE_APP_INSTANCE ?? env.PM2_INSTANCE_ID ?? env.INSTANCE_ID ?? null;
}

/**
 * dev.maxp.online runs on the production database. It must never run scheduled
 * work, answer customers, or open a merchant's WhatsApp / Telegram session: the
 * live server owns those, and a second connection would disconnect the merchant.
 */
function isDevCopy(env = process.env) {
  return env.MAXP_DEV_COPY === "true";
}

function shouldOwnSingletonWork(env = process.env) {
  if (isDevCopy(env)) return false;
  if (env.MAXP_SINGLETON_OWNER === "false") return false;
  if (env.MAXP_SINGLETON_OWNER === "true") return true;

  const instanceId = getProcessInstanceId(env);
  return instanceId === null || instanceId === "" || instanceId === "0";
}

module.exports = {
  getProcessInstanceId,
  isDevCopy,
  shouldOwnSingletonWork,
};
