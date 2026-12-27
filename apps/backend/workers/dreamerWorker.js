/**
 * @module dreamerWorker
 * @description Phase 9: Dreamer Worker Engine - async background worker that
 * consolidates memories overnight by extracting facts from raw conversations.
 */

const { getSharedPrismaClient } = require('../services/sharedDatabase');
const aiSdkClient = require('../services/aiSdkClient');

const LOOKBACK_MS = 48 * 60 * 60 * 1000;
// A conversation is read only after it went quiet, so facts come from the whole exchange.
const QUIET_MS = 30 * 60 * 1000;
const SCAN_LIMIT = 200;
const MAX_MESSAGES = 80;
const MAX_MESSAGE_CHARS = 600;
const MAX_FACTS_PER_CONVERSATION = 8;
const MAX_FACT_CHARS = 300;
// The ai-service reads customer memory by this marker (retrieve_episodic.py); older rows
// came from a word-matching fallback and are left out on purpose.
const FACT_SOURCE = 'DREAMER_V2';
const FACT_MARKER = `"source":"${FACT_SOURCE}"`;
// The whole memory of one customer; it is read into every prompt, so it stays small.
const MAX_FACTS_PER_CUSTOMER = 20;
const MAX_SUMMARIES = 5;

function parseMeta(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

class DreamerWorker {
  constructor({ batchSize = 5, maxPerRun = 40 } = {}) {
    this.batchSize = batchSize;
    this.maxPerRun = maxPerRun;
    this.prisma = null;
    this.interval = null;
  }

  _getPrisma() {
    if (!this.prisma) this.prisma = getSharedPrismaClient();
    return this.prisma;
  }

  /**
   * Conversations that went quiet and have messages the dreamer has not read yet:
   * never processed, or continued after the last pass.
   */
  async getUnprocessedConversations(companyId, limit = null) {
    const prisma = this._getPrisma();
    const now = Date.now();
    const since = new Date(now - LOOKBACK_MS);
    const quietBefore = new Date(now - QUIET_MS);
    try {
      const conversations = await prisma.conversation.findMany({
        where: {
          companyId,
          OR: [
            { lastMessageAt: { gte: since, lte: quietBefore } },
            { lastMessageAt: null, updatedAt: { gte: since, lte: quietBefore } },
          ],
        },
        take: SCAN_LIMIT,
        orderBy: { updatedAt: 'desc' },
        select: { id: true, metadata: true, lastMessageAt: true, createdAt: true, customerId: true },
      });
      return conversations
        .filter(c => {
          const readAt = parseMeta(c.metadata).dreamerAt;
          if (!readAt) return true;
          return (c.lastMessageAt || c.createdAt) > new Date(readAt);
        })
        .slice(0, limit || this.maxPerRun);
    } catch (error) {
      console.error('[DreamerWorker] Failed to fetch conversations:', error.message);
      return [];
    }
  }

  /** Stamps the conversation as read up to `readAt`, keeping whatever else is in its metadata. */
  async markProcessed(convId, readAt, summaryData = null) {
    const prisma = this._getPrisma();
    const current = await prisma.conversation.findUnique({ where: { id: convId }, select: { metadata: true } });
    const meta = { ...parseMeta(current?.metadata), dreamerProcessed: true, dreamerAt: readAt.toISOString() };
    if (summaryData?.summary) {
      meta.summary = summaryData.summary;
      meta.keyTopics = summaryData.keyTopics || [];
      meta.sentiment = summaryData.sentiment || 'NEUTRAL';
      // The agent sees only the last messages of a long conversation; these short notes
      // (read by retrieve_episodic.py) tell it what happened before them.
      const earlier = Array.isArray(meta.dreamerSummaries) ? meta.dreamerSummaries : [];
      meta.dreamerSummaries = [...earlier, { at: readAt.toISOString(), summary: summaryData.summary }]
        .slice(-MAX_SUMMARIES);
    }
    await prisma.conversation.update({ where: { id: convId }, data: { metadata: JSON.stringify(meta) } });
  }

  /** Keeps a customer's memory bounded: beyond the newest facts, the oldest stop being read. */
  async trimCustomerFacts(companyId, customerId, readAt) {
    const prisma = this._getPrisma();
    const overflow = await prisma.agenticMemoryFact.findMany({
      where: { companyId, customerId, validTo: null, metadata: { contains: FACT_MARKER } },
      orderBy: { createdAt: 'desc' },
      skip: MAX_FACTS_PER_CUSTOMER,
      select: { id: true },
    });
    if (overflow.length === 0) return;
    await prisma.agenticMemoryFact.updateMany({
      where: { id: { in: overflow.map(f => f.id) } },
      data: { validTo: readAt },
    });
  }

  /**
   * Main orchestration: reads the new messages of each quiet conversation, asks the
   * ai-service for durable customer facts, and stores the ones not already known.
   * A conversation the ai-service did not answer for stays unprocessed and is retried.
   */
  async consolidateMemory(companyId) {
    const conversations = await this.getUnprocessedConversations(companyId);
    const result = { processed: 0, factsCreated: 0, errors: [] };

    if (conversations.length === 0) return result;

    const prisma = this._getPrisma();

    // 1. Fetch the unread messages of each conversation
    const payloads = [];
    for (const conv of conversations) {
      try {
        const readAt = new Date();
        const lastReadAt = parseMeta(conv.metadata).dreamerAt;
        const rows = await prisma.message.findMany({
          where: {
            conversationId: conv.id,
            ...(lastReadAt ? { createdAt: { gt: new Date(lastReadAt) } } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: MAX_MESSAGES,
          select: { content: true, isFromCustomer: true },
        });
        const messages = rows
          .reverse()
          .map(m => ({
            content: String(m.content || '').trim().slice(0, MAX_MESSAGE_CHARS),
            is_from_customer: m.isFromCustomer,
          }))
          .filter(m => m.content && !/^(https?:\/\/|\/uploads\/)\S+$/.test(m.content));

        // Nothing the customer wrote: no facts to find, do not spend an AI call on it.
        if (!messages.some(m => m.is_from_customer)) {
          await this.markProcessed(conv.id, readAt);
          result.processed++;
          continue;
        }

        // What we already remember, so the ai-service adds only what is new and names what changed.
        const knownFacts = await prisma.agenticMemoryFact.findMany({
          where: { companyId, customerId: conv.customerId, validTo: null, metadata: { contains: FACT_MARKER } },
          orderBy: { createdAt: 'desc' },
          take: MAX_FACTS_PER_CUSTOMER,
          select: { id: true, content: true },
        });

        payloads.push({ conv, readAt, messages, knownFacts });
      } catch (error) {
        result.errors.push(`Conv ${conv.id}: ${error.message}`);
      }
    }

    // 2. Send them to the ai-service in small batches, so one bad answer costs one batch
    for (let i = 0; i < payloads.length; i += this.batchSize) {
      const batch = payloads.slice(i, i + this.batchSize);
      const answers = new Map();
      try {
        const pyResponse = await aiSdkClient.consolidateDreamer({
          companyId,
          conversations: batch.map(p => ({
            conversation_id: p.conv.id,
            known_facts: p.knownFacts,
            messages: p.messages,
          })),
          // Not 'facts': an ai-service that does not know this type refuses, and the batch is retried.
          consolidationType: 'customer_facts',
        });
        for (const r of pyResponse.results || []) answers.set(r.conversation_id, r);
      } catch (pyError) {
        console.warn('[DreamerWorker] AI consolidation failed, will retry next run:', pyError.message);
        result.errors.push(`AI consolidation: ${pyError.message}`);
        continue;
      }

      // 3. Store new facts and stamp each answered conversation
      for (const { conv, readAt, knownFacts } of batch) {
        const answer = answers.get(conv.id);
        if (!answer) continue;
        try {
          // A fact the customer corrected (new city, new size) stops being read; the row stays.
          const knownIds = new Set(knownFacts.map(f => f.id));
          const outdated = (answer.outdatedIds || []).filter(id => knownIds.has(id));
          if (outdated.length > 0) {
            await prisma.agenticMemoryFact.updateMany({
              where: { id: { in: outdated }, companyId, customerId: conv.customerId },
              data: { validTo: readAt },
            });
          }

          const seen = new Set();
          for (const fact of (answer.facts || []).slice(0, MAX_FACTS_PER_CONVERSATION)) {
            const content = String(fact.content || '').trim();
            if (content.length < 3 || content.length > MAX_FACT_CHARS || seen.has(content)) continue;
            // Phone, card and ID numbers do not belong in memory, whatever the model returned:
            // 9+ digits, also when written with single spaces, dots or dashes (+20 10 1234 5678).
            if (/[\d٠-٩](?:[\s.\-]?[\d٠-٩]){8,}/.test(content)) continue;
            seen.add(content);
            const known = await prisma.agenticMemoryFact.findFirst({
              where: { companyId, customerId: conv.customerId, content, validTo: null },
              select: { id: true },
            });
            if (known) continue;
            await prisma.agenticMemoryFact.create({
              data: {
                companyId,
                customerId: conv.customerId,
                type: fact.type === 'PREFERENCE' ? 'PREFERENCE' : 'FACT',
                content,
                confidence: fact.confidence || 0.8,
                importance: 3,
                metadata: JSON.stringify({
                  source: FACT_SOURCE,
                  conversationId: conv.id,
                  consolidatedAt: readAt.toISOString(),
                }),
              },
            });
            result.factsCreated++;
          }
          await this.trimCustomerFacts(companyId, conv.customerId, readAt);
          await this.markProcessed(conv.id, readAt, answer);
          result.processed++;
        } catch (error) {
          result.errors.push(`Conv ${conv.id}: ${error.message}`);
        }
      }
    }

    return result;
  }

  /**
   * Entry point.
   */
  async run(companyId) {
    if (!companyId) {
      throw new Error('companyId is required for DreamerWorker.run');
    }
    console.log(`[DreamerWorker] Starting memory consolidation for company ${companyId}`);
    const result = await this.consolidateMemory(companyId);
    console.log(`[DreamerWorker] Complete: ${result.processed} conversations, ${result.factsCreated} facts, ${result.errors.length} errors`);
    return result;
  }

  /**
   * Starts the background scheduler, running consolidateMemory for each companyId.
   */
  // Hourly: a run only sends conversations it has not read, so a shorter interval costs the
  // same per conversation and gets what a customer said into memory within about an hour.
  start({ intervalMs = 60 * 60 * 1000, runOnStart = false, companyIds = [] } = {}) {
    if (this.interval) return this.interval;

    const runScheduled = async () => {
      if (companyIds.length === 0) {
        console.warn('[DreamerWorker] No companyIds provided — scheduler skipping');
        return;
      }
      for (const companyId of companyIds) {
        try {
          await this.run(companyId);
        } catch (error) {
          console.error(`[DreamerWorker] Failed to consolidate company ${companyId}: ${error.message}`);
        }
      }
    };

    if (runOnStart) {
      setTimeout(runScheduled, 0);
    }

    this.interval = setInterval(runScheduled, intervalMs);
    if (typeof this.interval.unref === 'function') {
      this.interval.unref();
    }

    return this.interval;
  }

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }
}

module.exports = DreamerWorker;
