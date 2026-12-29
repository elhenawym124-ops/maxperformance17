const TurboService = require('../../turboService');
const { getSharedPrismaClient } = require('../../sharedDatabase');
const { listTurboServices, turboServiceForShipped, turboServiceForTicket } = require('../../turbo/turboAccounts');
const { isTicketClosed, mapTurboTicketMessage } = require('./turboTicketMessageMapper');

class TurboTicketAdapter {
  constructor(turboService = null) {
    this._service = turboService;
  }

  async _getService(companyId, apiKey = null, { ticketId = null, code = null } = {}) {
    if (this._service) return this._service;
    if (apiKey) return new TurboService(apiKey, companyId);
    const prisma = getSharedPrismaClient();
    if (ticketId) return turboServiceForTicket(prisma, { companyId, TurboService, ticketId });
    return turboServiceForShipped(prisma, { companyId, TurboService, codes: [code] });
  }

  async listTickets({ companyId, page = 1, perPage = 10, options = {}, apiKey = null } = {}) {
    if (this._service || apiKey) {
      return (await this._getService(companyId, apiKey)).getTickets(page, perPage, options);
    }
    const services = await listTurboServices(getSharedPrismaClient(), { companyId, TurboService });
    const lists = [];
    for (const { service } of services) {
      if (services.length === 1) return service.getTickets(page, perPage, options);
      lists.push(await service.getTickets(page, perPage, options).catch((error) => ({ success: false, error: error.message })));
    }
    const answered = lists.filter((list) => list?.success && Array.isArray(list.tickets));
    if (answered.length === 0) return lists[0];
    return { ...answered[0], tickets: answered.flatMap((list) => list.tickets) };
  }

  async getTicket({ companyId, ticketId, apiKey = null } = {}) {
    const service = await this._getService(companyId, apiKey, { ticketId });
    return service.getTicket(ticketId);
  }

  async getMessages({ companyId, ticketId, apiKey = null } = {}) {
    const service = await this._getService(companyId, apiKey, { ticketId });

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
    const service = await this._getService(companyId, apiKey, { ticketId });
    return service.replyToTicket(ticketId, message);
  }

  async create({ companyId, content, categoryId = 1, code = null, priority = 'medium', relatedTo = 'others', apiKey = null } = {}) {
    const service = await this._getService(companyId, apiKey, { code });
    return service.addTicket(content, categoryId, code, [], priority, relatedTo);
  }
}

module.exports = new TurboTicketAdapter();
