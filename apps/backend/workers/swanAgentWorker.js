'use strict';

/**
 * 👷 Swan Agent Background Worker
 * 
 * Runs 24/7 independently of any browser session.
 * Consumes inbound messages from BullMQ queue / In-memory queue.
 * Handles retry policy (3 attempts, backoff) and dead-letter queue (DLQ).
 */

const { SwanAgentService, SWAN_COMPANY_ID } = require('../services/swanAgentService');

class SwanAgentWorker {
  constructor(options = {}) {
    this.service = options.service || new SwanAgentService();
    this.queue = [];
    this.dlq = []; // Dead-Letter Queue
    this.isRunning = false;
    this.heartbeatTimer = null;
    this.workerLoopTimer = null;
    this.maxRetries = 3;
    this.backoffMs = 2000;
  }

  /**
   * Start the 24/7 Persistent Worker
   */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    console.log('🚀 [SWAN-WORKER] Persistent 24/7 Agent Worker started successfully.');
    console.log(`🏢 [SWAN-WORKER] Company: ${SWAN_COMPANY_ID} | Mode: SHADOW (Phase 1/2)`);

    // Start background processing loop
    this._startProcessingLoop();

    // Start 60-second Heartbeat
    this.heartbeatTimer = setInterval(() => {
      this._emitHeartbeat();
    }, 60000);
  }

  /**
   * Stop the Worker (Graceful shutdown)
   */
  stop() {
    this.isRunning = false;
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.workerLoopTimer) clearTimeout(this.workerLoopTimer);
    console.log('🛑 [SWAN-WORKER] Worker stopped.');
  }

  /**
   * Enqueue an incoming job
   */
  enqueueJob(jobData) {
    const job = {
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      data: jobData,
      attempts: 0,
      createdAt: Date.now(),
      nextAttemptAt: Date.now(),
    };
    this.queue.push(job);
    return job.id;
  }

  _startProcessingLoop() {
    const processNext = async () => {
      if (!this.isRunning) return;

      const now = Date.now();
      const jobIndex = this.queue.findIndex(j => j.nextAttemptAt <= now);

      if (jobIndex !== -1) {
        const [job] = this.queue.splice(jobIndex, 1);
        job.attempts++;

        try {
          // Process via Swan Agent Service
          const result = await this.service.processInboundMessage(job.data);
          job.result = result;
          job.status = 'COMPLETED';
        } catch (error) {
          console.error(`⚠️ [SWAN-WORKER] Job ${job.id} failed attempt ${job.attempts}:`, error.message);
          
          if (job.attempts < this.maxRetries) {
            // Exponential backoff
            const delay = this.backoffMs * Math.pow(2, job.attempts - 1);
            job.nextAttemptAt = Date.now() + delay;
            this.queue.push(job);
          } else {
            // Push to Dead-Letter Queue (DLQ)
            job.status = 'DEAD_LETTER';
            job.lastError = error.message;
            this.dlq.push(job);
            console.error(`🚨 [SWAN-WORKER] Job ${job.id} exceeded max retries. Moved to DLQ (${this.dlq.length} in DLQ).`);
          }
        }
      }

      // Schedule next loop iteration
      this.workerLoopTimer = setTimeout(processNext, 50);
    };

    processNext();
  }

  _emitHeartbeat() {
    const metrics = this.service.getDailyMetrics();
    console.log(`💓 [SWAN-HEARTBEAT] ${new Date().toISOString()} | Messages: ${metrics.totalMessages} | Auto: ${metrics.automationRatePercent}% | DLQ: ${this.dlq.length}`);
  }
}

module.exports = {
  SwanAgentWorker
};
