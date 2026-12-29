const aiServiceAdminClient = require('../services/aiServiceAdminClient');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

async function enrichWithCompanyNames(items = []) {
  if (!Array.isArray(items) || items.length === 0) return items;
  try {
    const prisma = getSharedPrismaClient();
    const companyIds = [...new Set(items.map((i) => i.company_id).filter(Boolean))];
    if (companyIds.length === 0) return items;

    const companies = await prisma.company.findMany({
      where: { id: { in: companyIds } },
      select: { id: true, name: true },
    });
    const map = new Map(companies.map((c) => [c.id, c.name]));
    return items.map((item) => ({
      ...item,
      companyName: map.get(item.company_id) || `شركة #${String(item.company_id || '').slice(0, 8)}`,
    }));
  } catch (err) {
    console.warn('[PLATFORM-ESCALATIONS] Company enrichment failed:', err.message);
    return items;
  }
}

async function listEscalations(req, res) {
  try {
    const { status, category, verdict, companyId, search, grouped, limit, offset } = req.query || {};
    const data = await aiServiceAdminClient.listPlatformEscalations({
      status,
      category,
      verdict,
      company_id: companyId,
      search,
      grouped: grouped === 'true' || grouped === '1' ? 'true' : undefined,
      limit,
      offset,
    });
    const items = await enrichWithCompanyNames(data?.items || []);
    return res.json({
      success: true,
      data: {
        items,
        summary: data?.summary || { total: items.length, submitted: 0, answered: 0, confirmed_for_devs: 0, shipped: 0, rejected: 0 },
        grouped: data?.grouped || [],
      },
    });
  } catch (err) {
    console.error('[PLATFORM-ESCALATIONS] listEscalations error:', err.message);
    return res.status(err.statusCode || 502).json({
      success: false,
      error: err.message || 'تعذر تحميل طلبات وتقييمات المنصة',
    });
  }
}

async function triageEscalation(req, res) {
  try {
    const data = await aiServiceAdminClient.triagePlatformEscalation(req.params.id);
    const [enriched] = await enrichWithCompanyNames(data?.item ? [data.item] : []);
    return res.json({ success: true, data: enriched || data?.item });
  } catch (err) {
    console.error('[PLATFORM-ESCALATIONS] triageEscalation error:', err.message);
    return res.status(err.statusCode || 502).json({
      success: false,
      error: err.message || 'تعذر تشغيل التقييم الذكي للطلب',
    });
  }
}

async function decideEscalation(req, res) {
  try {
    const { status, platformReply, platform_reply } = req.body || {};
    const resolvedBy = req.user?.email || req.user?.username || req.user?.id || 'super_admin';
    const data = await aiServiceAdminClient.decidePlatformEscalation(req.params.id, {
      status: status || undefined,
      platform_reply: platformReply !== undefined ? platformReply : platform_reply,
      resolved_by: String(resolvedBy),
    });
    const [enriched] = await enrichWithCompanyNames(data?.item ? [data.item] : []);
    return res.json({ success: true, data: enriched || data?.item });
  } catch (err) {
    console.error('[PLATFORM-ESCALATIONS] decideEscalation error:', err.message);
    return res.status(err.statusCode || 502).json({
      success: false,
      error: err.message || 'تعذر تحديث حالة الطلب',
    });
  }
}

async function getEscalationById(req, res) {
  try {
    const id = String(req.params.id || '').trim();
    const data = await aiServiceAdminClient.getPlatformEscalation(id);
    const match = data?.item;
    if (!match) {
      return res.status(404).json({ success: false, error: 'Platform escalation not found' });
    }
    const [enriched] = await enrichWithCompanyNames([match]);
    return res.json({ success: true, data: enriched || match });
  } catch (err) {
    if (err.statusCode === 404) {
      return res.status(404).json({ success: false, error: 'Platform escalation not found' });
    }
    console.error('[PLATFORM-ESCALATIONS] getEscalationById error:', err.message);
    return res.status(err.statusCode || 502).json({
      success: false,
      error: err.message || 'تعذر تحميل تفاصيل البلاغ',
    });
  }
}

async function streamEscalations(req, res) {
  if (typeof req.setTimeout === 'function') req.setTimeout(0);
  if (typeof res.setTimeout === 'function') res.setTimeout(0);

  const ac = new AbortController();
  let closed = false;
  const closeStream = () => {
    if (closed) return;
    closed = true;
    ac.abort();
    if (!res.writableEnded) {
      try { res.end(); } catch (_) {}
    }
  };

  req.on('close', closeStream);
  process.once('SIGTERM', closeStream);
  process.once('SIGINT', closeStream);

  let reader = null;
  try {
    const upstream = await aiServiceAdminClient.streamPlatformEscalations({ signal: ac.signal });
    if (!upstream || !upstream.ok || !upstream.body) {
      const status = upstream?.status || 502;
      const errText = upstream && typeof upstream.text === 'function'
        ? await upstream.text().catch(() => '')
        : '';
      if (!res.headersSent) {
        return res.status(status).json({
          success: false,
          error: errText.slice(0, 300) || 'تعذر فتح البث الحي لتصعيدات المنصة',
        });
      }
      return closeStream();
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    reader = upstream.body.getReader();
    while (!closed && !res.writableEnded) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && !closed && !res.writableEnded) {
        res.write(Buffer.from(value));
      }
    }
  } catch (err) {
    if (!closed && err?.name !== 'AbortError') {
      console.error('[PLATFORM-ESCALATIONS] streamEscalations error:', err.message);
      if (!res.headersSent) {
        return res.status(err.statusCode || 502).json({
          success: false,
          error: err.message || 'تعذر فتح البث الحي لتصعيدات المنصة',
        });
      }
    }
  } finally {
    if (reader) {
      try { await reader.cancel(); } catch (_) {}
    }
    req.off?.('close', closeStream);
    process.off?.('SIGTERM', closeStream);
    process.off?.('SIGINT', closeStream);
    if (!res.writableEnded) {
      try { res.end(); } catch (_) {}
    }
  }
}

module.exports = {
  listEscalations,
  getEscalationById,
  triageEscalation,
  decideEscalation,
  streamEscalations,
};
