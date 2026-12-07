#!/usr/bin/env node

/**
 * hide_internal_marketplace_apps.js
 *
 * Idempotently hides internal/test apps ('hello-app', 'agent-reports')
 * from the public marketplace catalog by setting isPublic = false ONLY.
 * Keeps isActive, monthlyPrice, and all companyApp installations untouched.
 */

const { getSharedPrismaClientAsync, closeSharedDatabase } = require('../../services/sharedDatabase');

const INTERNAL_APP_SLUGS = ['hello-app', 'agent-reports'];

/**
 * Pure planner: given marketplaceApp rows ({ id, slug, isPublic }),
 * returns only the rows that currently have isPublic === true, with a strict
 * update payload touching ONLY { isPublic: false }.
 *
 * @param {Array<{ id: string, slug: string, isPublic: boolean }>} apps
 * @returns {Array<{ id: string, slug: string, data: { isPublic: false } }>}
 */
function planHideUpdates(apps) {
  if (!Array.isArray(apps)) return [];

  const updates = [];
  for (const app of apps) {
    if (!app || !app.id) continue;
    if (app.isPublic === true) {
      updates.push({
        id: app.id,
        slug: app.slug,
        data: { isPublic: false },
      });
    }
  }
  return updates;
}

async function main() {
  try {
    const prisma = await getSharedPrismaClientAsync();

    for (const slug of INTERNAL_APP_SLUGS) {
      const app = await prisma.marketplaceApp.findUnique({ where: { slug } });

      if (!app) {
        console.warn(`[hide-internal-apps] Warning: app "${slug}" not found in database — skipping.`);
        continue;
      }

      const installCount = await prisma.companyApp.count({ where: { appId: app.id } });
      console.log(
        `[hide-internal-apps] Found "${app.slug}" (${app.id}): isActive=${app.isActive}, isPublic=${app.isPublic}, companyApp installs=${installCount}`
      );

      const planned = planHideUpdates([app]);
      if (planned.length === 0) {
        console.log(`[hide-internal-apps] "${app.slug}" is already hidden (isPublic=false) — no-op.`);
        continue;
      }

      const update = planned[0];
      await prisma.marketplaceApp.update({
        where: { id: update.id },
        data: update.data,
      });

      console.log(
        `[hide-internal-apps] Updated "${update.slug}" -> isPublic=false (isActive unchanged, ${installCount} companyApp installs preserved).`
      );
    }
  } finally {
    await closeSharedDatabase();
  }
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[hide-internal-apps] Error:', err);
      process.exit(1);
    });
}

module.exports = {
  INTERNAL_APP_SLUGS,
  planHideUpdates,
  main,
};
