const assert = require('assert');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'marketplace-hub-test-secret';
const {
  getMetadata,
  calculateMarketplaceProfit,
  compareMarketplaces,
  getOpportunitiesCatalog,
  generateQrCode,
} = require('../services/marketplaceHubCalculatorService');
const aiService = require('../services/marketplaceHubAiService');
const opsService = require('../services/marketplaceHubOpsService');
const stage3Service = require('../services/marketplaceHubStage3Service');

async function runTests() {
  const meta = getMetadata();
  assert.strictEqual(meta.countries.length, 3, 'Should expose 3 regional countries');
  assert.ok(meta.amazonCategories.length >= 30, 'Should include Amazon categories');

  const amazonRes = calculateMarketplaceProfit({
    platform: 'amazon',
    country: 'EGY',
    shipmentType: 'EASY_SHIP',
    category: 'home',
    productCost: 100,
    profitMarginPct: 30,
    weightGrams: 500,
    lengthCm: 20,
    widthCm: 15,
    heightCm: 10,
  });
  assert.strictEqual(amazonRes.currency, 'EGP');
  assert.strictEqual(amazonRes.netProfit, 30);
  assert.strictEqual(amazonRes.basePrice, 130);
  assert.ok(amazonRes.finalSellingPrice > amazonRes.basePrice);

  const noonRes = calculateMarketplaceProfit({
    platform: 'noon',
    country: 'KSA',
    fulfillmentType: 'FBN',
    packageType: 'STANDARD',
    productFamily: 'electronics',
    productCost: 200,
    profitMarginPct: 25,
    weightKg: 1.5,
  });
  assert.strictEqual(noonRes.currency, 'SAR');
  assert.strictEqual(noonRes.netProfit, 50);

  const jumiaRes = calculateMarketplaceProfit({
    platform: 'jumia',
    country: 'EGY',
    productFamily: 'fashion',
    productSize: 'MEDIUM',
    warehouseType: 'JUMIA_EXPRESS',
    productCost: 150,
    profitMarginPct: 20,
  });
  assert.strictEqual(jumiaRes.currency, 'EGP');
  assert.strictEqual(jumiaRes.netProfit, 30);

  const trendyolRes = calculateMarketplaceProfit({
    platform: 'trendyol',
    country: 'UAE',
    mainCategory: 'clothing',
    isNewSeller: true,
    productCost: 80,
    profitMarginPct: 35,
    weightKg: 0.8,
  });
  assert.strictEqual(trendyolRes.currency, 'AED');
  assert.strictEqual(trendyolRes.netProfit, 28);

  const opps = getOpportunitiesCatalog('EGY', 'home');
  assert.ok(opps.length >= 1 && opps[0].amazonUrl.includes('amazon.eg'));

  // Phase 2 Wallet & Plan Math Tests
  const walletInit = await aiService.getWalletSummary('test-co-1', null);
  assert.strictEqual(walletInit.wallet.balance, 30);
  const deducted = await aiService.deductCredits('test-co-1', 'leo', 2, 'Unit test', null);
  assert.strictEqual(deducted.wallet.balance, 28);
  const planMath = aiService.calculateCustomPlan({ studio: 10, alpha: 30, leo: 50, emma: 100, bekam: 20 });
  assert.strictEqual(planMath.totalCredits, 550);
  assert.strictEqual(planMath.discountPct, 20);
  assert.ok(planMath.discountedPriceUsd < planMath.listPriceUsd);

  const draft = await aiService.saveStudioDraft({ companyId: 'test-co-1', title: 'Test Lamp' }, null);
  const drafts = await aiService.listStudioDrafts('test-co-1', null);
  assert.strictEqual(drafts.length, 1);
  assert.strictEqual(drafts[0].id, draft.id);

  // Phase 3 & 4 Ops Tests
  const vendors = opsService.getVendors({ country: 'EGY', category: 'Wholesalers' });
  assert.ok(vendors.vendors.length >= 1);

  const csv = opsService.parseMarketplaceCsv({
    platform: 'amazon',
    csvText: 'sku,title,price,quantity\nSKU-1,Coffee Maker,499,12',
  });
  assert.strictEqual(csv.totalRowsParsed, 1);
  assert.strictEqual(csv.previewRows[0].sku, 'SKU-1');

  const conn = await opsService.saveConnection({
    companyId: 'test-co-1',
    platform: 'jumia',
    country: 'EGY',
    storeName: 'MaxP Egypt',
    credentials: { clientId: 'demo' },
  }, null);
  assert.strictEqual(conn.status, 'CONFIGURED');

  const oauthUnconfigured = opsService.buildAmazonOAuthConsentUrl('EGY', '');
  assert.strictEqual(oauthUnconfigured.ready, false);
  const oauthConfigured = opsService.buildAmazonOAuthConsentUrl('EGY', 'amzn1.sp.solution.demo');
  assert.strictEqual(oauthConfigured.ready, true);
  assert.ok(oauthConfigured.oauthUrl.includes('sellercentral.amazon.eg'));

  const agg = opsService.aggregateOrdersToAnalytics([
    { AmazonOrderId: '902-1', OrderStatus: 'Unshipped', FulfillmentChannel: 'MFN', SalesChannel: 'Amazon.com', OrderTotal: { CurrencyCode: 'USD', Amount: '11.01' }, NumberOfItemsShipped: 0, NumberOfItemsUnshipped: 1, PurchaseDate: '2026-11-25T10:00:00Z' },
  ], { region: 'na', marketplaceId: 'ATVPDKIKX0DER', mode: 'sandbox', country: 'EGY', dateRange: '30d' });
  assert.strictEqual(agg.overview.totalOrders, 1);
  assert.strictEqual(agg.overview.totalRevenue, 11.01);
  assert.strictEqual(agg.payments.grossSales, 11.01);
  assert.ok(agg.payments.netPayout > 0);

  const searchUrls = aiService.buildMarketplaceSearchUrls('EGY', 'coffee maker');
  assert.ok(searchUrls.amazon.includes('amazon.eg/s?k=coffee%20maker'));
  assert.ok(searchUrls.noon.includes('noon.com/egypt-en'));
  assert.ok(searchUrls.jumia.includes('jumia.com.eg'));

  const catalogRows = await opsService.listCompanyCatalogProducts('test-co-1', '', null);
  assert.ok(Array.isArray(catalogRows));
  const pushPreview = await opsService.pushCsvRowsToMaxpCatalog('test-co-1', [{ sku: 'S1', title: 'Lamp', price: 100, stock: 5 }], null);
  assert.strictEqual(pushPreview.mode, 'preview_only');

  const candidates = aiService.buildAiCandidateList([
    { provider: 'GOOGLE', apiKey: 'k1', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/', aiModelConfigs: [{ modelName: 'gemini-2.0-flash' }] },
  ], null);
  assert.ok(candidates.length >= 2);
  assert.strictEqual(candidates[0].baseUrl, 'https://generativelanguage.googleapis.com/v1beta');
  assert.strictEqual(candidates[0].model, 'gemini-2.0-flash');

  // Rabta Stage 2 Tests: Compare, Landed Cost, 8 Connectors, Listing Health & Stock Distribution
  const shopifyLanded = calculateMarketplaceProfit({
    platform: 'shopify',
    country: 'KSA',
    productCost: 100,
    overheadCost: 20,
    storageMonths: 2,
    profitMarginPct: 25,
    weightKg: 1,
  });
  assert.strictEqual(shopifyLanded.landedCost, 128);
  assert.strictEqual(shopifyLanded.netProfit, 32);

  const cmpAll = compareMarketplaces({
    country: 'KSA',
    productCost: 100,
    overheadCost: 10,
    profitMarginPct: 25,
    weightKg: 1,
    platforms: ['amazon', 'noon', 'shopify', 'zid', 'shein'],
  });
  assert.strictEqual(cmpAll.comparisons.length, 5);
  assert.ok(cmpAll.mostCompetitivePlatform && cmpAll.lowestFeePlatform);

  const healthWeak = await aiService.assessAndFixListingHealth({
    titleAr: 'منتج',
    titleEn: 'Item',
    descriptionAr: 'قصير',
    imageCount: 1,
    imageAltCoveragePct: 0,
    attributesJson: 'invalid-json',
    fixWithAi: false,
  }, null);
  assert.ok(healthWeak.audit.score < 30);
  assert.strictEqual(healthWeak.audit.grade, 'D');

  const healthStrong = await aiService.assessAndFixListingHealth({
    titleAr: 'سماعة بلوتوث لاسلكية عازلة للضوضاء احترافية',
    titleEn: 'Wireless Noise Cancelling Bluetooth Headphones Pro',
    descriptionAr: 'سماعة رأس عالية الدقة تدعم العزل النشط للضوضاء وبطارية تدوم 40 ساعة متواصلة مع شحن سريع USB-C وحقيبة حماية أصلية للمنزل والسفر.',
    brand: 'SoundCore',
    bulletPoints: ['عزل ضوضاء', 'بطارية 40 ساعة', 'شحن سريع'],
    imageCount: 5,
    imageAltCoveragePct: 100,
    attributesJson: JSON.stringify({ color: 'Black', connectivity: 'Bluetooth 5.3' }),
    fixWithAi: false,
  }, null);
  assert.strictEqual(healthStrong.audit.score, 100);
  assert.strictEqual(healthStrong.audit.grade, 'A');

  const shopifyConn = await opsService.saveConnection({
    companyId: 'test-co-1',
    platform: 'shopify',
    country: 'KSA',
    storeName: 'My Shopify Store',
    credentials: { storeUrl: 'demo.myshopify.com', apiSecret: 'shpat_demo' },
  }, null);
  assert.strictEqual(shopifyConn.platform, 'shopify');

  const dist = opsService.computeAllocationMatrix(
    [
      { id: 'p1', sku: 'SKU-1', name: 'Espresso Maker', warehouseName: 'Riyadh WH', quantity: 20, reserved: 2, availableStock: 18 },
      { id: 'p2', sku: 'SKU-2', name: 'Filter Pack', warehouseName: 'Riyadh WH', quantity: 2, reserved: 0, availableStock: 2 },
    ],
    ['amazon', 'noon'],
    { safetyBuffer: 2, channelShares: { amazon: 60, noon: 40 } }
  );
  assert.strictEqual(dist.items[0].distributable, 16);
  assert.strictEqual(dist.items[0].channelAllocations.amazon, 9);
  assert.strictEqual(dist.items[0].channelAllocations.noon, 6);
  assert.strictEqual(dist.items[1].conflicts.length, 1);

  // Stage 3 Tests: Cost Groups, Currency Policy, ZIP SKU Unpacker, Custom Fields, Sync Policy & Tickets
  const cg = await stage3Service.saveCostGroup('test-co-1', {
    name: 'Small parcel',
    items: [
      { label: 'Packaging', type: 'FIXED', value: 15 },
      { label: 'Payment fee', type: 'PERCENT', value: 2 },
    ],
  }, null);
  assert.strictEqual(cg.name, 'Small parcel');
  const cgCalc = calculateMarketplaceProfit({
    platform: 'noon',
    country: 'EGY',
    productCost: 100,
    profitMarginPct: 25,
    costGroupItems: cg.items,
  });
  assert.strictEqual(cgCalc.costGroupFixed, 15);
  assert.ok(cgCalc.costGroupPctFee > 0);
  assert.strictEqual(cgCalc.landedCost, 115);

  const curPolicy = await stage3Service.saveCurrencyPolicy('test-co-1', {
    reportingCurrency: 'SAR',
    amountView: 'REPORTING',
    freezeHistoricalRates: true,
  }, null);
  assert.strictEqual(curPolicy.reportingCurrency, 'SAR');
  assert.strictEqual(curPolicy.amountView, 'REPORTING');

  const cf = await stage3Service.saveCustomField('test-co-1', {
    name: 'Battery health (%)',
    fieldType: 'PERCENT',
    scope: 'VARIANT',
  }, null);
  assert.strictEqual(cf.scope, 'VARIANT');
  assert.strictEqual((await stage3Service.listCustomFields('test-co-1', null)).length, 1);

  // Minimal stored PKZIP builder (0-compression) verifying ZIP SKU folder parser
  const makeTestZip = (files) => {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const f of files) {
      const nameBuf = Buffer.from(f.name, 'utf8');
      const dataBuf = Buffer.from(f.data);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0);
      lh.writeUInt16LE(20, 4);
      lh.writeUInt16LE(0, 8);
      lh.writeUInt32LE(dataBuf.length, 18);
      lh.writeUInt32LE(dataBuf.length, 22);
      lh.writeUInt16LE(nameBuf.length, 26);
      locals.push(lh, nameBuf, dataBuf);

      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0);
      ch.writeUInt16LE(20, 4);
      ch.writeUInt16LE(20, 6);
      ch.writeUInt32LE(dataBuf.length, 20);
      ch.writeUInt32LE(dataBuf.length, 24);
      ch.writeUInt16LE(nameBuf.length, 28);
      ch.writeUInt32LE(offset, 42);
      centrals.push(ch, nameBuf);
      offset += lh.length + nameBuf.length + dataBuf.length;
    }
    const cdBuf = Buffer.concat(centrals);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(files.length, 8);
    eocd.writeUInt16LE(files.length, 10);
    eocd.writeUInt32LE(cdBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, cdBuf, eocd]).toString('base64');
  };
  const zipRes = await stage3Service.processBulkSkuImagesZip('test-co-1', makeTestZip([
    { name: 'SKU-500/1.jpg', data: 'fake-jpg-1' },
    { name: 'SKU-500/2.jpg', data: 'fake-jpg-2' },
    { name: 'SKU-600/1.png', data: 'fake-png-1' },
  ]), null);
  assert.strictEqual(zipRes.totalImages, 3);
  assert.strictEqual(zipRes.skuCount, 2);
  assert.strictEqual(zipRes.groups[0].mainImage.fileName, '1.jpg');
  assert.strictEqual(zipRes.groups[0].gallery.length, 1);

  await stage3Service.saveInventorySyncPolicy('test-co-1', {
    frequencyMin: 30,
    toleranceQty: 1,
    zeroAction: 'DISABLE',
    conflictPolicy: 'MANUAL_REVIEW',
  }, null);
  const scanRes = await stage3Service.scanStockDiscrepancies('test-co-1', {
    snapshots: [
      { sku: 'SKU-1', channel: 'amazon', maxpQty: 10, channelQty: 6 },
      { sku: 'SKU-2', channel: 'noon', maxpQty: 10, channelQty: 11 },
    ],
  }, null);
  assert.strictEqual(scanRes.ticketsCreatedOrUpdated, 1);
  const resolvedAll = await stage3Service.resolveAllStockTickets('test-co-1', 'USE_MAXP', null);
  assert.strictEqual(resolvedAll.resolvedCount, 1);

  // Exact fee identity over all supported platforms and countries
  const allPlatforms = ['amazon', 'noon', 'jumia', 'trendyol', 'shopify', 'zid', 'woocommerce', 'shein'];
  for (const countryCode of ['EGY', 'KSA', 'UAE']) {
    for (const plat of allPlatforms) {
      if (plat === 'jumia' && countryCode !== 'EGY') continue;
      const res = calculateMarketplaceProfit({
        platform: plat,
        country: countryCode,
        productCost: 100,
        overheadCost: 10,
        profitMarginPct: 25,
        weightKg: 1,
        weightGrams: 500,
        category: 'home',
        productFamily: 'home_kitchen',
        productSize: 'SMALL',
        mainCategory: 'clothing',
        lengthCm: 20,
        widthCm: 15,
        heightCm: 10,
      });
      assert.ok(Number.isFinite(res.finalSellingPrice), `finite price for ${plat}/${countryCode}`);
      assert.ok(Number.isFinite(res.netProfit), `finite profit for ${plat}/${countryCode}`);
      const identity = res.productCost + res.overheadCost + res.feesBreakdown.totalFees + res.netProfit;
      assert.ok(
        Math.abs(identity - res.finalSellingPrice) <= 0.05 + 1e-9,
        `fee identity broken for ${plat}/${countryCode}: ${identity} vs ${res.finalSellingPrice}`
      );
      assert.ok(Number.isFinite(res.feesBreakdown.vatOnFees), `vatOnFees exposed for ${plat}/${countryCode}`);
    }
  }

  assert.throws(
    () => calculateMarketplaceProfit({ platform: 'jumia', country: 'KSA', productCost: 100 }),
    (err) => err.statusCode === 400 && err.message === 'منصة جوميا متاحة في مصر فقط.'
  );
  assert.throws(
    () => calculateMarketplaceProfit({ platform: 'unknown-market', country: 'EGY', productCost: 100 }),
    (err) => err.statusCode === 400 && err.message === 'منصة غير مدعومة'
  );
  const cmpNoJumia = compareMarketplaces({
    country: 'KSA',
    productCost: 100,
    profitMarginPct: 20,
    weightKg: 1,
    platforms: ['amazon', 'jumia'],
  });
  assert.strictEqual(cmpNoJumia.comparisons.length, 1);
  assert.strictEqual(cmpNoJumia.comparisons[0].platform, 'amazon');

  const zeroWeight = calculateMarketplaceProfit({
    platform: 'amazon',
    country: 'EGY',
    productCost: 'abc',
    overheadCost: '',
    profitMarginPct: '',
    weightGrams: 0,
    weightKg: 0,
    lengthCm: 'bad',
    widthCm: '',
    heightCm: 0,
    storageMonths: 'x',
  });
  assert.ok(Number.isFinite(zeroWeight.finalSellingPrice) && !Number.isNaN(zeroWeight.netProfit));
  assert.strictEqual(zeroWeight.productCost, 0);

  assert.throws(
    () => calculateMarketplaceProfit({
      platform: 'amazon',
      country: 'EGY',
      productCost: 100,
      profitMarginPct: 20,
      costGroupItems: [{ label: 'huge', type: 'PERCENT', value: 95 }],
    }),
    (err) => err.statusCode === 400 && err.message === 'مجموع الرسوم أكبر من سعر البيع. راجع نسب التكاليف.'
  );

  try {
    const qrPng = await generateQrCode({ content: 'https://maxp.online', size: 240, format: 'png' });
    assert.strictEqual(qrPng.mimeType, 'image/png');
  } catch (err) {
    if (!String(err.message).includes('not installed')) throw err;
    console.log('SKIPPED server-side qrcode render test (qrcode package not installed in local node_modules)');
  }

  console.log('ALL MARKETPLACE HUB SERVICE TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
