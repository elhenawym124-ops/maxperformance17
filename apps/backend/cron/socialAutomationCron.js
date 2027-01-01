/**
 * socialAutomationCron.js
 * Scans recent unanswered Facebook comments: first the comment->reply/DM rules, then the pages and posts
 * that answer automatically (delayed, refused for a while, or cut by a restart).
 * Runs every minute; per-person throttles live in the service.
 */

const cron = require('node-cron');
const automationService = require('../services/social/socialAutomationService');
const { answerWaitingComments } = require('../services/comments/autoReply');

let isRunning = false;
let task = null;

async function tick() {
  if (isRunning) return 0;
  isRunning = true;
  try {
    const processed = await automationService.processPending({ limit: 20 });
    const answered = await answerWaitingComments();
    if (answered) console.log(`[COMMENT-CRON] answered=${answered}`);
    if (processed) {
      console.log(`[SOCIAL-AUTOMATION-CRON] processed=${processed}`);
    }
    return processed;
  } catch (error) {
    console.error('[SOCIAL-AUTOMATION-CRON] tick failed:', error?.message || error);
    return 0;
  } finally {
    isRunning = false;
  }
}

function startSocialAutomationCron() {
  if (task) return task;
  task = cron.schedule('* * * * *', tick);
  console.log('✅ [SOCIAL-AUTOMATION-CRON] started (every minute)');
  return task;
}

module.exports = { startSocialAutomationCron, tick };
