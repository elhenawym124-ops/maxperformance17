/**
 * Onboarding guide provisioning.
 *
 * Spawns `onboarding-guide-agent` ("مرشد" — the new-merchant companion) the moment a
 * subscription activates, next to the legacy default agent spawn. The guide's only job is
 * to help the merchant finish store setup (it has read/guide tools only).
 *
 * Note: ai-service lists agents newest-first (created_at DESC) and the dashboard copilot
 * default resolves to the first ACTIVE agent with the `dashboard` channel — so "مرشد"
 * (spawned last) naturally becomes the merchant's dashboard greeter until they change
 * the default via PUT /ai/default-agent.
 *
 * Contract: idempotent + non-blocking. Never throws into the billing flow.
 */
const aiServiceAdminClient = require("../services/aiServiceAdminClient");

const ONBOARDING_GUIDE_SLUG = "onboarding-guide-agent";
const ONBOARDING_GUIDE_ROLE = "ONBOARDING_GUIDE";
const ONBOARDING_GUIDE_NAME = "مرشد — دليل العميل الجديد";

function asList(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.agents)) return raw.agents;
  return [];
}

async function findExistingOnboardingGuide(companyId) {
  const raw = await aiServiceAdminClient.listAgents(companyId);
  return asList(raw).find(
    (a) =>
      a &&
      String(a.status || "").toUpperCase() !== "ARCHIVED" &&
      (a.template_slug === ONBOARDING_GUIDE_SLUG ||
        String(a.role || "").toUpperCase() === ONBOARDING_GUIDE_ROLE)
  );
}

/**
 * @param {string} companyId
 * @param {string} source log tag (billing-wallet | lp-activate | billing-webhook)
 * @returns {Promise<{skipped?: boolean, created?: boolean, agentId?: string, error?: string}>}
 */
async function spawnOnboardingGuideAgent(companyId, source = "billing") {
  if (!companyId) return { error: "companyId is required" };
  try {
    const existing = await findExistingOnboardingGuide(companyId);
    if (existing) return { skipped: true, agentId: existing.id };

    const created = await aiServiceAdminClient.spawnAgent({
      companyId,
      templateSlug: ONBOARDING_GUIDE_SLUG,
      name: ONBOARDING_GUIDE_NAME,
      icon: "🧭",
    });
    return { created: true, agentId: created && created.id };
  } catch (e) {
    console.warn(`[ONBOARDING-GUIDE][${source}] spawn skipped (non-blocking):`, e.message);
    return { error: e.message };
  }
}

module.exports = {
  spawnOnboardingGuideAgent,
  findExistingOnboardingGuide,
  ONBOARDING_GUIDE_SLUG,
};
