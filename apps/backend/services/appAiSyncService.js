'use strict';

/**
 * Fire-and-forget bridge: tell the AI service that a tenant's app activation
 * changed. Must never fail or slow the marketplace install/uninstall response.
 *
 * AI side: POST /admin/apps/sync invalidates the tenant app cache immediately
 * and, on install, refreshes the capability catalog in the background.
 */

const aiServiceAdminClient = require('./aiServiceAdminClient');

function notify(companyId, appSlug, action) {
  if (!companyId) return Promise.resolve(null);
  return aiServiceAdminClient
    .syncApp({ companyId, appSlug, action })
    .catch((err) => {
      console.warn(`[app-ai-sync] ${action} sync skipped:`, err.message);
      return null;
    });
}

function notifyAppInstalled({ companyId, appSlug } = {}) {
  return notify(companyId, appSlug, 'install');
}

function notifyAppUninstalled({ companyId, appSlug } = {}) {
  return notify(companyId, appSlug, 'uninstall');
}

module.exports = { notifyAppInstalled, notifyAppUninstalled };
