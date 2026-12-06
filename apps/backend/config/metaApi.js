// Meta Graph API — v27.0 صدرت 4 نوفمبر 2026 (v26.0 كانت 29 يوليو 2026).
const DEFAULT_META_GRAPH_API_VERSION = "v27.0";

function getMetaGraphApiVersion() {
  return process.env.META_GRAPH_API_VERSION || DEFAULT_META_GRAPH_API_VERSION;
}

function getMetaGraphApiBaseUrl() {
  return `https://graph.facebook.com/${getMetaGraphApiVersion()}`;
}

function getMetaOAuthBaseUrl() {
  return `https://www.facebook.com/${getMetaGraphApiVersion()}`;
}

module.exports = {
  DEFAULT_META_GRAPH_API_VERSION,
  getMetaGraphApiBaseUrl,
  getMetaGraphApiVersion,
  getMetaOAuthBaseUrl,
};
