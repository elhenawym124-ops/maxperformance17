const TurboService = require('../../turboService');
const { isTicketClosed, mapTurboTicketMessage } = require('./turboTicketMessageMapper');

class TurboTicketAdapter {
  constructor(turboService = null) {
    this._service = turboService;
  }

  _getService(companyId, apiKey = null) {
    if (this._service) return this._service;
    return new TurboService(apiKey, companyId);
  }

  async listTickets({ companyId, page = 1, perPage = 10, options = {}, apiKey = null } = {}) {
    const service = this._getService(companyId, apiKey);
    return service.getTickets(page, perPage, options);
  }

  async getTicket({ companyId, ticketId, apiKey = null } = {}) {
    const service = this._getService(companyId, apiKey);
    return service.getTicket(ticketId);
  }

  async getMessages({ companyId, ticketId, apiKey = null } = {}) {
    const service = this._getService(companyId, apiKey);

    const result = await service.getTicketLog(ticketId).catch(() => null);

    // Turbo's /log feed is unreliable: for tickets answered by an agent it often
    // returns an empty feed while /show returns the full `messages` array.
    // Merge both sources so a carrier reply is never missed (live ticket 3180128
    // had 2 messages yet the sync pulled 0).
    let detailTicket = null;
    let detailMessages = [];
    try {
      const detail = await service.getTicket(ticketId);
      if (detail && detail.success) {
        detailTicket = detail.ticket || null;
        const candidate = detailTicket?.messages || detailTicket?.replies;
        detailMessages = Array.isArray(candidate) ? candidate : [];
      }
    } catch (detailError) {
      console.warn('[TURBO-TICKET-ADAPTER] ticket detail fallback failed:', detailError.message);
    }

    const rawLogs = Array.isArray(result?.logs) ? result.logs : [];
    const combined = [...rawLogs, ...detailMessages];

    if (!result?.success && combined.length === 0) {
      return { success: false, messages: [], error: result?.error || 'Failed to fetch messages' };
    }

    const seen = new Set();
    const messages = [];
    for (const log of combined) {
      const mapped = mapTurboTicketMessage(log, detailTicket?.agent?.id);
      if (!mapped || seen.has(mapped.externalId)) continue;
      seen.add(mapped.externalId);
      messages.push(mapped);
    }

    return {
      success: true,
      messages,
      closed: isTicketClosed(detailTicket),
      ticket: result?.ticket || detailTicket,
    };
  }

  async reply({ companyId, ticketId, message, apiKey = null } = {}) {
    const service = this._getService(companyId, apiKey);
    return service.replyToTicket(ticketId, message);
  }

  async create({ companyId, content, categoryId = 1, code = null, priority = 'medium', relatedTo = 'others', apiKey = null } = {}) {
    const service = this._getService(companyId, apiKey);
    return service.addTicket(content, categoryId, code, [], priority, relatedTo);
  }
}

module.exports = new TurboTicketAdapter();
