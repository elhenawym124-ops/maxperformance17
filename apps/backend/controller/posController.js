const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { PosError } = require('../services/pos/posMoney');
const { canManagePos } = require('../services/pos/posAccess');
const settingsService = require('../services/pos/posSettingsService');
const catalogService = require('../services/pos/posCatalogService');
const saleService = require('../services/pos/posSaleService');
const shiftService = require('../services/pos/posShiftService');
const returnService = require('../services/pos/posReturnService');
const reportService = require('../services/pos/posReportService');
const tabService = require('../services/pos/posTabService');
const { syncTab } = require('../services/pos/posTabSync');

/** Runs one action for the caller's company and turns its result, or its error, into JSON. */
const action = (run) => async (req, res) => {
  try {
    const companyId = req.user?.effectiveCompanyId || req.user?.companyId;
    if (!companyId) throw new PosError(403, 'NO_COMPANY', 'غير مصرح');
    const context = { companyId, user: req.user, canManage: canManagePos(req.user), body: req.body || {} };
    const { data, ...rest } = await run(context, req);
    res.json({ success: true, data, ...rest });
  } catch (error) {
    if (error instanceof PosError) {
      return res.status(error.status).json({
        success: false, code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}),
      });
    }
    console.error('[POS]', req.method, req.path, error);
    res.status(500).json({ success: false, message: 'حدث خطأ أثناء معالجة الطلب' });
  }
};

/** A new sale also goes to WooCommerce and to the owner's order alerts, in the background. */
function announceSale(companyId, order) {
  try {
    const { getWooCommerceAutoExportService } = require('../services/wooCommerceAutoExportService');
    getWooCommerceAutoExportService().exportOrderAsync(order.id);
  } catch (error) {
    console.log('⚠️ [POS] WooCommerce auto-export skipped:', error.message);
  }
  try {
    const { alertNewOrder } = require('../services/orderStatusAlertService');
    alertNewOrder({ companyId, order, orderId: order.id, source: 'pos', prisma: getSharedPrismaClient() })
      .catch((error) => console.warn('⚠️ [ORDER-NEW-ALERT] pos dispatch failed:', error?.message || error));
  } catch (error) {
    console.warn('⚠️ [ORDER-NEW-ALERT] pos bootstrap failed:', error?.message);
  }
}

const createPOSOrder = action(async (context) => {
  const { sale, duplicate } = await saleService.createSale(context);
  const { order, ...record } = sale;
  if (!duplicate) announceSale(context.companyId, order);
  return { data: { ...order, sale: record }, duplicate, message: 'تم إنشاء الطلب بنجاح' };
});

module.exports = {
  createPOSOrder,
  bootstrap: action(async ({ companyId, canManage }, req) => ({
    data: await catalogService.getBootstrap(companyId, req.query.registerId, canManage),
  })),
  catalog: action(async ({ companyId }, req) => ({ data: await catalogService.getCatalog(companyId, req.query) })),
  updateSettings: action(async ({ companyId, body }) => ({ data: await settingsService.updateSettings(companyId, body) })),
  listRegisters: action(async ({ companyId }) => ({ data: await settingsService.listRegisters(companyId) })),
  saveRegister: action(async ({ companyId, body }, req) => ({
    data: await settingsService.saveRegister(companyId, req.params.id, body),
  })),
  findSale: action(async ({ companyId }, req) => ({
    data: await saleService.findSaleByReceipt(companyId, req.params.receiptNumber),
  })),
  recentSales: action(async ({ companyId }, req) => ({ data: await reportService.recentSales(companyId, req.query.registerId) })),
  report: action(async ({ companyId }, req) => ({ data: await reportService.getReport(companyId, req.query) })),
  salesToReview: action(async ({ companyId }) => ({ data: await saleService.listSalesToReview(companyId) })),
  markReviewed: action(async ({ companyId, user }, req) => ({
    data: { reviewed: await saleService.markReviewed(companyId, req.params.id, user.id) },
  })),
  createReturn: action(async (context) => {
    const { record, duplicate } = await returnService.createReturn(context);
    return { data: record, duplicate };
  }),
  listTabs: action(async ({ companyId }) => ({ data: await tabService.listTabs(companyId) })),
  saveTab: action(async (context, req) => ({ data: await tabService.saveTab({ ...context, id: req.params.id }) })),
  syncTab: action(async (context, req) => ({ data: await syncTab({ ...context, id: req.params.id }) })),
  voidLine: action(async (context, req) => ({ data: await tabService.voidLine({ ...context, id: req.params.id }) })),
  openShift: action(async (context) => ({ data: await shiftService.openShift(context) })),
  currentShift: action(async ({ companyId }, req) => ({
    data: await shiftService.getCurrentShift(companyId, req.query.registerId),
  })),
  addCashMovement: action(async (context, req) => ({
    data: await shiftService.addCashMovement({ ...context, shiftId: req.params.id }),
  })),
  closeShift: action(async (context, req) => ({
    data: await shiftService.closeShift({ ...context, shiftId: req.params.id }),
  })),
  listShifts: action(async ({ companyId }, req) => ({ data: await shiftService.listShifts(companyId, req.query) })),
  getShift: action(async ({ companyId }, req) => ({ data: await shiftService.getShift(companyId, req.params.id) })),
};
