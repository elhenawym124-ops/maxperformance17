'use strict';

const { readAgencyActivity } = require('../services/agencyActivityLogService');

/**
 * GET /agency/activity
 * سجل نشاط الوكالة — مجمّع لكل العملاء، أو لعميل واحد عبر ?clientId=...
 * Query: clientId, action, from, to, q, limit (max 200), offset
 */
const getActivityLog = async (req, res) => {
    try {
        const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'تعذر تحديد الشركة الحالية' });
        }

        const query = req.query || {};
        const limit = Number(query.limit) || 40;
        const offset = Number(query.offset) || 0;

        const result = await readAgencyActivity({
            companyId,
            clientId: query.clientId ? String(query.clientId) : null,
            action: query.action ? String(query.action) : null,
            from: query.from ? String(query.from) : null,
            to: query.to ? String(query.to) : null,
            q: query.q ? String(query.q) : null,
            limit,
            offset,
        });

        return res.json({
            success: true,
            data: result.items,
            total: result.total,
            hasMore: result.hasMore,
            stats: result.stats,
            actions: result.actions,
        });
    } catch (error) {
        console.error('❌ [AGENCY] getActivityLog error:', error);
        return res.status(500).json({ success: false, message: 'فشل جلب سجل نشاط الوكالة' });
    }
};

module.exports = { getActivityLog };
