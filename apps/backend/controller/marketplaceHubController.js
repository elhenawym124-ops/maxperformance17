const marketplaceHubService = require('../services/marketplaceHubCalculatorService');
const marketplaceHubAiService = require('../services/marketplaceHubAiService');
const marketplaceHubOpsService = require('../services/marketplaceHubOpsService');
const marketplaceHubConnectionService = require('../services/marketplaceHubConnectionService');
const marketplaceHubStage3Service = require('../services/marketplaceHubStage3Service');
const marketplaceHubChannelStockService = require('../services/marketplaceHubChannelStockService');

function getCompanyId(req) {
  return req.user?.companyId || req.user?.company?.id || 'default';
}

function handleError(res, error, fallbackMessage) {
  const status = error.statusCode || 500;
  if (status >= 500) console.error('[MarketplaceHub]', error);
  return res.status(status).json({
    success: false,
    message: error.message || fallbackMessage,
  });
}

exports.getMetadata = async (req, res) => {
  try {
    return res.json({ success: true, data: marketplaceHubService.getMetadata() });
  } catch (error) {
    return handleError(res, error, 'Failed to load marketplace metadata');
  }
};

exports.calculateProfit = async (req, res) => {
  try {
    const { productCost } = req.body || {};
    if (productCost === undefined || productCost === null || Number(productCost) < 0) {
      return res.status(400).json({ success: false, message: 'Valid productCost is required' });
    }
    return res.json({ success: true, data: marketplaceHubService.calculateMarketplaceProfit(req.body) });
  } catch (error) {
    return handleError(res, error, 'Failed to calculate marketplace fees');
  }
};

exports.getOpportunities = async (req, res) => {
  try {
    const { country = 'EGY', search = '' } = req.query || {};
    return res.json({ success: true, data: marketplaceHubService.getOpportunitiesCatalog(country, search) });
  } catch (error) {
    return handleError(res, error, 'Failed to fetch opportunities');
  }
};

exports.generateQr = async (req, res) => {
  try {
    const result = await marketplaceHubService.generateQrCode(req.body || {});
    return res.json({ success: true, data: result });
  } catch (error) {
    const status = error.message === 'QR content is required' ? 400 : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to generate QR code' });
  }
};

exports.getWallet = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.getWalletSummary(getCompanyId(req));
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to load credit wallet');
  }
};

exports.calculateCustomPlan = async (req, res) => {
  try {
    return res.json({ success: true, data: marketplaceHubAiService.calculateCustomPlan(req.body || {}) });
  } catch (error) {
    return handleError(res, error, 'Failed to calculate custom plan');
  }
};

exports.generateCopy = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.generateProductCopy({
      ...(req.body || {}),
      companyId: getCompanyId(req),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to generate product copy');
  }
};

exports.generateImageBrief = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.generateImageBriefAndAsset({
      ...(req.body || {}),
      companyId: getCompanyId(req),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to process image brief');
  }
};

exports.generatePrefill = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.generateMarketplacePrefill({
      ...(req.body || {}),
      companyId: getCompanyId(req),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to generate marketplace prefill');
  }
};

exports.sellerCopilot = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.sellerCopilotChat({
      ...(req.body || {}),
      companyId: getCompanyId(req),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to contact seller copilot');
  }
};

exports.listDrafts = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.listStudioDrafts(getCompanyId(req));
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to fetch studio drafts');
  }
};

exports.saveDraft = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.saveStudioDraft({
      ...(req.body || {}),
      companyId: getCompanyId(req),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to save studio draft');
  }
};

exports.getVendors = async (req, res) => {
  try {
    const data = marketplaceHubOpsService.getVendors(req.query || {});
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to load vendors');
  }
};

exports.importCsv = async (req, res) => {
  try {
    const data = marketplaceHubOpsService.parseMarketplaceCsv(req.body || {});
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to parse CSV');
  }
};

exports.listConnections = async (req, res) => {
  try {
    const connections = await marketplaceHubOpsService.listConnections(getCompanyId(req));
    const amazonOAuth = marketplaceHubOpsService.buildAmazonOAuthConsentUrl(
      req.query?.country || 'EGY',
      undefined,
      { companyId: getCompanyId(req), userId: req.user?.id || '' },
    );
    return res.json({ success: true, data: { connections, amazonOAuth } });
  } catch (error) {
    return handleError(res, error, 'Failed to load channel connections');
  }
};

exports.saveConnection = async (req, res) => {
  try {
    const body = req.body || {};
    const data = await marketplaceHubConnectionService.saveVerifiedConnection({
      companyId: getCompanyId(req),
      platform: body.platform,
      country: body.country,
      storeName: body.storeName,
      authMode: body.authMode,
      credentials: body.credentials,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to save channel connection');
  }
};

exports.verifyConnection = async (req, res) => {
  try {
    const data = await marketplaceHubConnectionService.verifySavedConnection(
      getCompanyId(req),
      req.params?.platform,
      req.params?.country,
    );
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to verify channel connection');
  }
};

exports.deleteConnection = async (req, res) => {
  try {
    const { platform, country } = req.params;
    const data = await marketplaceHubOpsService.removeConnection(getCompanyId(req), platform, country);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to remove channel connection');
  }
};

exports.testAmazonSandbox = async (req, res) => {
  try {
    const data = await marketplaceHubOpsService.testAmazonSandbox(req.body || {});
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to test Amazon SP-API Sandbox');
  }
};

exports.getDashboardAnalytics = async (req, res) => {
  try {
    const source = req.method === 'GET' ? req.query || {} : req.body || {};
    const data = await marketplaceHubOpsService.getChannelAnalytics({
      companyId: getCompanyId(req),
      country: source.country || 'EGY',
      dateRange: source.dateRange || '30d',
      region: source.region || 'na',
      mode: source.mode || (source.credentials ? 'sandbox' : 'production'),
      credentials: source.credentials,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to load channel analytics');
  }
};

exports.comparePrices = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.compareMarketplacePrices({
      ...(req.body || {}),
      companyId: getCompanyId(req),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to compare marketplace prices');
  }
};

exports.getPriceHistory = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.getPriceCompareHistory(getCompanyId(req));
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to load price history');
  }
};

exports.exchangeAmazonOAuth = async (req, res) => {
  try {
    const data = await marketplaceHubOpsService.exchangeAmazonOAuthCode({
      ...(req.body || {}),
      companyId: getCompanyId(req),
      userId: req.user?.id || '',
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to complete Amazon OAuth');
  }
};

exports.getCompanyCatalog = async (req, res) => {
  try {
    const data = await marketplaceHubOpsService.listCompanyCatalogProducts(
      getCompanyId(req),
      req.query?.search || ''
    );
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to load company catalog');
  }
};

exports.pushToCompanyCatalog = async (req, res) => {
  try {
    const data = await marketplaceHubOpsService.pushCsvRowsToMaxpCatalog(
      getCompanyId(req),
      req.body?.rows || []
    );
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to push products to MaxP catalog');
  }
};

exports.lookupAmazonCatalog = async (req, res) => {
  try {
    const { companyId: _ignoredCompanyId, ...body } = req.body || {};
    const data = await marketplaceHubOpsService.lookupAmazonCatalog({
      ...body,
      companyId: getCompanyId(req),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to lookup Amazon catalog');
  }
};

exports.compareMarketplaces = async (req, res) => {
  try {
    const { productCost } = req.body || {};
    if (productCost === undefined || productCost === null || Number(productCost) < 0) {
      return res.status(400).json({ success: false, message: 'Valid productCost is required' });
    }
    return res.json({ success: true, data: marketplaceHubService.compareMarketplaces(req.body) });
  } catch (error) {
    return handleError(res, error, 'Failed to compare marketplace fees');
  }
};

exports.assessListingHealth = async (req, res) => {
  try {
    const data = await marketplaceHubAiService.assessAndFixListingHealth({
      ...(req.body || {}),
      companyId: getCompanyId(req),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to assess listing health');
  }
};

exports.testStoreConnection = async (req, res) => {
  try {
    const data = await marketplaceHubOpsService.testStoreConnection(req.body || {});
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to verify channel connection');
  }
};

exports.getStockDistribution = async (req, res) => {
  try {
    const data = await marketplaceHubOpsService.getStockDistributionPlan(getCompanyId(req));
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to load stock distribution plan');
  }
};

exports.saveStockDistribution = async (req, res) => {
  try {
    const data = await marketplaceHubOpsService.saveStockDistributionRules(getCompanyId(req), req.body || {});
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to save stock distribution rules');
  }
};

// ─── Stage 3: Cost Groups, Currency Policy, ZIP Images, Custom Fields & Sync Tickets ─
exports.listCostGroups = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.listCostGroups(getCompanyId(req)) });
  } catch (error) {
    return handleError(res, error, 'Failed to load cost groups');
  }
};

exports.saveCostGroup = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.saveCostGroup(getCompanyId(req), req.body || {}) });
  } catch (error) {
    return handleError(res, error, 'Failed to save cost group');
  }
};

exports.deleteCostGroup = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.deleteCostGroup(getCompanyId(req), req.params.id) });
  } catch (error) {
    return handleError(res, error, 'Failed to delete cost group');
  }
};

exports.getCurrencyPolicy = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.getCurrencyPolicy(getCompanyId(req)) });
  } catch (error) {
    return handleError(res, error, 'Failed to load currency policy');
  }
};

exports.saveCurrencyPolicy = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.saveCurrencyPolicy(getCompanyId(req), req.body || {}) });
  } catch (error) {
    return handleError(res, error, 'Failed to save currency policy');
  }
};

exports.importSkuZip = async (req, res) => {
  try {
    const data = await marketplaceHubStage3Service.processBulkSkuImagesZip(getCompanyId(req), req.body?.zipBase64);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Failed to process SKU ZIP archive');
  }
};

exports.listCustomFields = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.listCustomFields(getCompanyId(req)) });
  } catch (error) {
    return handleError(res, error, 'Failed to load custom fields');
  }
};

exports.saveCustomField = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.saveCustomField(getCompanyId(req), req.body || {}) });
  } catch (error) {
    return handleError(res, error, 'Failed to save custom field');
  }
};

exports.deleteCustomField = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.deleteCustomField(getCompanyId(req), req.params.id) });
  } catch (error) {
    return handleError(res, error, 'Failed to delete custom field');
  }
};

exports.getInventorySyncPolicy = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.getInventorySyncPolicy(getCompanyId(req)) });
  } catch (error) {
    return handleError(res, error, 'Failed to load inventory sync policy');
  }
};

exports.saveInventorySyncPolicy = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.saveInventorySyncPolicy(getCompanyId(req), req.body || {}) });
  } catch (error) {
    return handleError(res, error, 'Failed to save inventory sync policy');
  }
};

exports.listStockTickets = async (req, res) => {
  try {
    return res.json({ success: true, data: await marketplaceHubStage3Service.listStockTickets(getCompanyId(req)) });
  } catch (error) {
    return handleError(res, error, 'Failed to load stock tickets');
  }
};

exports.scanStockDiscrepancies = async (req, res) => {
  try {
    return res.json({
      success: true,
      data: await marketplaceHubChannelStockService.scanChannelStock(getCompanyId(req)),
    });
  } catch (error) {
    return handleError(res, error, 'Failed to scan stock discrepancies');
  }
};

exports.resolveStockTicket = async (req, res) => {
  try {
    return res.json({
      success: true,
      data: await marketplaceHubChannelStockService.pushTicketStock(getCompanyId(req), req.params.id),
    });
  } catch (error) {
    return handleError(res, error, 'Failed to resolve stock ticket');
  }
};

exports.resolveAllStockTickets = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const allTickets = await marketplaceHubStage3Service.listStockTickets(companyId);
    let resolvedCount = 0;
    const failed = [];
    // 50 per request keeps the call inside the proxy timeout; the rest stay listed.
    for (const ticket of allTickets.filter((t) => t.status === 'UNRESOLVED').slice(0, 50)) {
      const ticketId = ticket.id || ticket.itemKey;
      try {
        await marketplaceHubChannelStockService.pushTicketStock(companyId, ticketId);
        resolvedCount += 1;
      } catch (error) {
        failed.push({ id: ticketId, message: error.message || 'تعذر تحديث الكمية على القناة.' });
      }
    }
    const tickets = await marketplaceHubStage3Service.listStockTickets(companyId);
    return res.json({ success: true, data: { resolvedCount, failed, tickets } });
  } catch (error) {
    return handleError(res, error, 'Failed to resolve stock tickets');
  }
};
