/**
 * ARC-1 P3 — generator registry for the daily agent reports cycle.
 *
 * GATE RESULT (2026-11-30, `C:/maxp-arc1`): the repository has **no callable
 * generator** for any of the five report types. The slugs appear only in
 * `controller/agentReportsController.js` (default type rows) and in the tests;
 * `apps/ai-service/skills` has 42 skills, none of which produce these reports.
 * Production reports are written from outside the repo through
 * `POST /api/v1/agent-reports/reports` (Hermes agents), so there is nothing to
 * wire here yet.
 *
 * Per the ticket gate, a missing generator is NEVER invented: each entry is
 * declared `enabled: false` with an explicit reason, and the coordinator records
 * the execution as SKIPPED and moves on. Enabling one later means flipping
 * `enabled` and giving `run({companyId, from, to})` that resolves
 * `{reportId?, itemsNew, coverage: {sourcesOk, sourcesTotal}}`.
 */

function disabled(slug, reason, extra = {}) {
  return {
    slug,
    weekly: false,
    enabled: false,
    reason,
    ...extra,
    run: async () => {
      throw new Error(`generator "${slug}" is not implemented in this repository`);
    },
  };
}

const NO_REPO_GENERATOR =
  'لا يوجد مولّد داخل الريبو لهذا النوع — التقارير تُكتب من خارج الريبو عبر POST /agent-reports/reports';

const GENERATORS = [
  disabled('competitor-daily', NO_REPO_GENERATOR),
  disabled('ai-update', NO_REPO_GENERATOR),
  disabled('github-daily', NO_REPO_GENERATOR),
  disabled('agent-skills', NO_REPO_GENERATOR),
  disabled('competitor-analysis', NO_REPO_GENERATOR, {
    weekly: true,
    weeklyDay: 7, // ISO weekday 7 = Sunday (Africa/Cairo)
  }),
];

const GENERATOR_SLUGS = GENERATORS.map((entry) => entry.slug);

function listGenerators() {
  return GENERATORS;
}

function getGenerator(slug) {
  const normalized = typeof slug === 'string' ? slug.trim() : '';
  if (!normalized) return null;
  return GENERATORS.find((entry) => entry.slug === normalized) || null;
}

function enabledGenerators() {
  return GENERATORS.filter((entry) => entry.enabled === true);
}

module.exports = {
  GENERATORS,
  GENERATOR_SLUGS,
  NO_REPO_GENERATOR,
  listGenerators,
  getGenerator,
  enabledGenerators,
};
