/**
 * @module aiReplyQueueRoutes
 * @description Diagnostics for the durable AI-reply queue
 * (services/aiReply/inboundQueue.js): is it live, and how many inbound
 * events are waiting / stuck per company.
 */

const express = require('express');
const verifyToken = require('../utils/verifyToken');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

const router = express.Router();
router.use(verifyToken.authenticateToken);

function getCompanyId(req) {
  return req.user?.companyId || req.user?.company?.id || req.headers['x-company-id'] || null;
}

// GET /reply-queue — queue switch, Redis liveness and pending counters
router.get('/reply-queue', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });

    const inboundQueue = require('../services/aiReply/inboundQueue');
    const enabled = inboundQueue.isQueueEnabled();
    let queueConnected = false;
    let bull = null;
    if (enabled) {
      try {
        const { Queue } = require('bullmq');
        const probe = new Queue(inboundQueue.QUEUE_NAME, { connection: require('../config/redis') });
        bull = await probe.getJobCounts('waiting', 'active', 'delayed', 'failed');
        queueConnected = true;
        await probe.close().catch(() => {});
      } catch (_) {
        queueConnected = false;
      }
    }

    const [row] = await getSharedPrismaClient().$queryRawUnsafe(
      `SELECT
         (count(*) FILTER (WHERE status = 'PENDING'))::int AS pending,
         (count(*) FILTER (WHERE status = 'PROCESSING'))::int AS processing,
         (count(*) FILTER (WHERE status = 'FAILED'))::int AS failed,
         (count(*) FILTER (WHERE status = 'DONE' AND "createdAt" > now() - interval '1 hour'))::int AS done_last_hour
       FROM ai_inbound_events WHERE "companyId" = $1`,
      companyId
    ).catch(() => [{ pending: 0, processing: 0, failed: 0, done_last_hour: 0 }]);

    return res.json({ success: true, enabled, queueConnected, bull, ...row });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
