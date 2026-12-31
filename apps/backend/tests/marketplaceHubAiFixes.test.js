const assert = require('assert');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'marketplace-hub-test-secret';

const ai = require('../services/marketplaceHubAiService');

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

function chatResponse(content) {
  return jsonResponse({ choices: [{ message: { content } }] });
}

async function withFetch(handler, fn) {
  const originalFetch = global.fetch;
  global.fetch = handler;
  try {
    return await fn();
  } finally {
    global.fetch = originalFetch;
  }
}

async function withImageGenerator(handler, fn) {
  const controller = require('../controller/aiImageController');
  const original = controller.generateImage;
  controller.generateImage = handler;
  try {
    return await fn();
  } finally {
    controller.generateImage = original;
  }
}

function makePrisma({ rows = [], walletBalance = 30, monthlyAllowance = 30, createdAt = new Date(), transactions = [], withConfig = false } = {}) {
  const wallet = {
    id: `wallet-${Math.random().toString(36).slice(2)}`,
    companyId: 'default',
    balance: walletBalance,
    monthlyAllowance,
    planTier: 'STARTER',
    createdAt,
    updatedAt: new Date(),
  };
  const txns = transactions.map((t) => ({ ...t }));
  const configs = [];
  const calls = { updateMany: [] };

  const matchBalance = (current, condition) => {
    if (typeof condition === 'number') return current === condition;
    if (condition && typeof condition === 'object') {
      if (typeof condition.gte === 'number' && current < condition.gte) return false;
      if (typeof condition.lte === 'number' && current > condition.lte) return false;
      if (typeof condition.gt === 'number' && current <= condition.gt) return false;
      if (typeof condition.lt === 'number' && current >= condition.lt) return false;
    }
    return true;
  };

  const prisma = {
    wallet,
    txns,
    configs,
    calls,
    aiKey: {
      findMany: async () => rows,
    },
    marketplaceCreditWallet: {
      upsert: async () => ({ ...wallet }),
      updateMany: async ({ where, data }) => {
        calls.updateMany.push({ where, data });
        if (where.id && where.id !== wallet.id) return { count: 0 };
        if (!matchBalance(wallet.balance, where.balance)) return { count: 0 };
        if (typeof data.balance === 'number') wallet.balance = data.balance;
        else if (data.balance && typeof data.balance.decrement === 'number') wallet.balance -= data.balance.decrement;
        wallet.updatedAt = new Date();
        return { count: 1 };
      },
      findUnique: async () => ({ ...wallet }),
      update: async () => {
        throw new Error('deductCredits must use conditional updateMany');
      },
    },
    marketplaceCreditTransaction: {
      findFirst: async ({ where }) => {
        const match = txns.find((tx) => {
          if (where.walletId && tx.walletId !== where.walletId) return false;
          if (where.tool && tx.tool !== where.tool) return false;
          if (where.createdAt?.gte && new Date(tx.createdAt).getTime() < new Date(where.createdAt.gte).getTime()) return false;
          return true;
        });
        return match || null;
      },
      findMany: async ({ where, take }) => {
        const list = txns
          .filter((tx) => !where?.companyId || tx.companyId === where.companyId)
          .slice()
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        return typeof take === 'number' ? list.slice(0, take) : list;
      },
      create: async ({ data }) => {
        const row = { id: `tx-${txns.length + 1}`, createdAt: new Date(), ...data };
        txns.push(row);
        return row;
      },
    },
    $transaction: async (fn) => fn(prisma),
  };

  if (withConfig) {
    prisma.marketplaceHubConfig = {
      create: async ({ data }) => {
        const row = { id: `cfg-${configs.length + 1}`, createdAt: new Date(Date.now() + configs.length), ...data };
        configs.push(row);
        return row;
      },
      findMany: async ({ where, orderBy, take }) => {
        let list = configs.filter((row) => {
          if (where.companyId && row.companyId !== where.companyId) return false;
          if (where.category && row.category !== where.category) return false;
          if (where.id?.in && !where.id.in.includes(row.id)) return false;
          if (where.id?.notIn && where.id.notIn.includes(row.id)) return false;
          return true;
        });
        if (orderBy?.createdAt === 'desc') {
          list = list.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        }
        return typeof take === 'number' ? list.slice(0, take) : list;
      },
      deleteMany: async ({ where }) => {
        let removed = 0;
        for (let i = configs.length - 1; i >= 0; i -= 1) {
          const row = configs[i];
          let match = true;
          if (where.companyId && row.companyId !== where.companyId) match = false;
          if (where.category && row.category !== where.category) match = false;
          if (where.id?.in && !where.id.in.includes(row.id)) match = false;
          if (where.id?.notIn && where.id.notIn.includes(row.id)) match = false;
          if (match) {
            configs.splice(i, 1);
            removed += 1;
          }
        }
        return { count: removed };
      },
    };
  }
  return prisma;
}

function mockAiRow(overrides = {}) {
  return {
    id: 'key-1',
    provider: 'OPENROUTER',
    apiKey: 'sk-test-key',
    baseUrl: 'https://openrouter.ai/api/v1',
    companyId: 'company-a',
    keyType: 'COMPANY',
    priority: 1,
    isActive: true,
    currentUsage: 0,
    maxRequestsPerDay: 0,
    aiModelConfigs: [{ modelName: 'openai/gpt-4o-mini' }],
    ...overrides,
  };
}

async function testMonthlyRefill() {
  const oldDate = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  const prisma = makePrisma({ walletBalance: 5, monthlyAllowance: 30, createdAt: oldDate });
  prisma.wallet.companyId = 'refill-co';
  const summary = await ai.getWalletSummary('refill-co', prisma);
  assert.strictEqual(summary.wallet.balance, 30, 'old wallet refills to monthly allowance');
  const refillTx = prisma.txns.find((tx) => tx.tool === 'monthly_refill');
  assert.ok(refillTx, 'monthly_refill transaction recorded');
  assert.strictEqual(refillTx.creditsDelta, 25);
  assert.strictEqual(refillTx.balanceAfter, 30);

  await ai.getWalletSummary('refill-co', prisma);
  assert.strictEqual(prisma.txns.filter((tx) => tx.tool === 'monthly_refill').length, 1, 'refill runs once per month');

  const highPrisma = makePrisma({ walletBalance: 40, monthlyAllowance: 30, createdAt: oldDate });
  highPrisma.wallet.companyId = 'rich-co';
  const highSummary = await ai.getWalletSummary('rich-co', highPrisma);
  assert.strictEqual(highSummary.wallet.balance, 40, 'refill never lowers a balance');
  const zeroTx = highPrisma.txns.find((tx) => tx.tool === 'monthly_refill');
  assert.ok(zeroTx);
  assert.strictEqual(zeroTx.creditsDelta, 0);
  await ai.getWalletSummary('rich-co', highPrisma);
  assert.strictEqual(highPrisma.txns.filter((tx) => tx.tool === 'monthly_refill').length, 1);

  const newPrisma = makePrisma({ walletBalance: 5, monthlyAllowance: 30, createdAt: new Date() });
  newPrisma.wallet.companyId = 'new-co';
  const newSummary = await ai.getWalletSummary('new-co', newPrisma);
  assert.strictEqual(newSummary.wallet.balance, 5, 'wallet created this month is not refilled');
  assert.strictEqual(newPrisma.txns.filter((tx) => tx.tool === 'monthly_refill').length, 0);
}

async function testAtomicCredits() {
  const prisma = makePrisma({ walletBalance: 5, monthlyAllowance: 30, createdAt: new Date() });
  prisma.wallet.companyId = 'deduct-co';
  const deducted = await ai.deductCredits('deduct-co', 'leo', 2, 'test', prisma);
  assert.strictEqual(deducted.wallet.balance, 3);
  const decrementCall = prisma.calls.updateMany.find((c) => c.data?.balance?.decrement === 2);
  assert.ok(decrementCall, 'deduct uses updateMany decrement');
  assert.strictEqual(decrementCall.where.balance.gte, 2);
  assert.ok(prisma.txns.some((tx) => tx.tool === 'leo' && tx.creditsDelta === -2 && tx.balanceAfter === 3));

  const beforeCount = prisma.txns.length;
  const originalUpdateMany = prisma.marketplaceCreditWallet.updateMany;
  prisma.marketplaceCreditWallet.updateMany = async () => ({ count: 0 });
  await assert.rejects(
    () => ai.deductCredits('deduct-co', 'leo', 2, 'race', prisma),
    (err) => err.statusCode === 402 && /رصيد الكريدت غير كافٍ/.test(err.message)
  );
  assert.strictEqual(prisma.txns.length, beforeCount, 'failed atomic deduction records no transaction');
  prisma.marketplaceCreditWallet.updateMany = originalUpdateMany;

  const emptyPrisma = makePrisma({ walletBalance: 0, createdAt: new Date() });
  emptyPrisma.wallet.companyId = 'empty-co';
  await assert.rejects(
    () => ai.assertCredits('empty-co', 'leo', 1, emptyPrisma),
    (err) => err.statusCode === 402 && err.message === 'رصيد الكريدت غير كافٍ (المتاح: 0، المطلوب: 1)'
  );

  let fetchCalls = 0;
  const noCreditPrisma = makePrisma({ rows: [mockAiRow()], walletBalance: 0, createdAt: new Date() });
  noCreditPrisma.wallet.companyId = 'no-credit-co';
  await withFetch(async () => {
    fetchCalls += 1;
    return chatResponse('{"title":"x"}');
  }, async () => {
    await assert.rejects(
      () => ai.generateProductCopy({ companyId: 'no-credit-co', productInfo: 'lamp' }, noCreditPrisma),
      (err) => err.statusCode === 402
    );
  });
  assert.strictEqual(fetchCalls, 0, 'AI provider is not called when credits are insufficient');
}

async function testAiParsingAndNormalization() {
  const rows = [mockAiRow()];
  const prisma = makePrisma({ rows, walletBalance: 30, createdAt: new Date() });
  prisma.wallet.companyId = 'parse-co';

  const fenced = await withFetch(
    async () => chatResponse('```json\n{"title":123,"description":{"nested":true},"bulletPoints":"one","searchKeywords":["k1",2]}\n```'),
    () => ai.generateProductCopy({ companyId: 'parse-co', productInfo: 'lamp' }, prisma)
  );
  assert.strictEqual(typeof fenced.copy.title, 'string');
  assert.strictEqual(fenced.copy.title, '123');
  assert.strictEqual(typeof fenced.copy.description, 'string');
  assert.ok(Array.isArray(fenced.copy.bulletPoints));
  assert.ok(fenced.copy.bulletPoints.every((item) => typeof item === 'string'));
  assert.ok(Array.isArray(fenced.copy.searchKeywords));
  assert.ok(fenced.copy.searchKeywords.every((item) => typeof item === 'string'));
  assert.strictEqual(prisma.wallet.balance, 28);

  const surrounded = await withFetch(
    async () => chatResponse('Sure, here is the JSON:\n{"title":"T","description":"D","bulletPoints":["a","b"],"searchKeywords":["x"]}\nDone.'),
    () => ai.generateProductCopy({ companyId: 'parse-co', productInfo: 'lamp' }, prisma)
  );
  assert.strictEqual(surrounded.copy.title, 'T');
  assert.deepStrictEqual(surrounded.copy.bulletPoints, ['a', 'b']);
  assert.strictEqual(prisma.wallet.balance, 26);

  const walletBefore = prisma.wallet.balance;
  const txBefore = prisma.txns.length;
  await withFetch(
    async () => chatResponse('this is not json'),
    async () => {
      await assert.rejects(
        () => ai.generateProductCopy({ companyId: 'parse-co', productInfo: 'lamp' }, prisma),
        (err) => err.statusCode === 502 && err.message === 'رد الذكاء الاصطناعي غير مكتمل. حاول مرة أخرى.'
      );
    }
  );
  assert.strictEqual(prisma.wallet.balance, walletBefore, 'invalid AI answer is free');
  assert.strictEqual(prisma.txns.length, txBefore);

  await withFetch(
    async () => chatResponse('[]'),
    async () => {
      await assert.rejects(
        () => ai.generateProductCopy({ companyId: 'parse-co', productInfo: 'lamp' }, prisma),
        (err) => err.statusCode === 502 && err.message === 'رد الذكاء الاصطناعي غير مكتمل. حاول مرة أخرى.'
      );
    }
  );
  assert.strictEqual(prisma.wallet.balance, walletBefore);

  const configPrisma = makePrisma({ rows, walletBalance: 30, createdAt: new Date(), withConfig: true });
  configPrisma.wallet.companyId = 'compare-co';
  const now = Date.now();
  for (let i = 0; i < 20; i += 1) {
    configPrisma.configs.push({
      id: `cfg-old-${i}`,
      companyId: 'compare-co',
      category: 'PRICE_COMPARE',
      itemKey: `old-${i}`,
      payloadJson: JSON.stringify({ id: `old-${i}` }),
      createdAt: new Date(now - (i + 1) * 60000),
    });
  }
  const compareRes = await withFetch(
    async () => chatResponse('{"productTitle":123,"estimatedRange":{"min":"10","max":"nope","currency":5},"recommendedStrategy":{"a":1},"platformNotes":{"bad":true}}'),
    () => ai.compareMarketplacePrices({ companyId: 'compare-co', country: 'KSA', platforms: ['amazon', 'noon'], query: 'coffee maker' }, configPrisma)
  );
  assert.strictEqual(typeof compareRes.entry.analysis.productTitle, 'string');
  assert.strictEqual(compareRes.entry.analysis.estimatedRange.min, 10);
  assert.strictEqual(compareRes.entry.analysis.estimatedRange.max, null);
  assert.strictEqual(typeof compareRes.entry.analysis.estimatedRange.currency, 'string');
  assert.ok(Array.isArray(compareRes.entry.analysis.platformNotes));
  assert.strictEqual(configPrisma.configs.length, 20, 'older price comparisons are deleted beyond newest 20');
  const created = configPrisma.configs.find((row) => row.itemKey === compareRes.entry.id);
  assert.ok(created && created.category === 'PRICE_COMPARE');
  assert.strictEqual(created.payloadJson, JSON.stringify(compareRes.entry));
  const history = await ai.getPriceCompareHistory('compare-co', configPrisma);
  assert.strictEqual(history.length, 20);
  assert.strictEqual(history[0].id, compareRes.entry.id);
}

async function testCompletionCandidatesAndGoogleHeader() {
  const rows = [
    mockAiRow({ apiKey: 'central-key', keyType: 'CENTRAL', priority: 1, companyId: null }),
    mockAiRow({ apiKey: 'own-key', keyType: 'COMPANY', companyId: 'company-a', priority: 5 }),
    mockAiRow({ apiKey: 'exhausted-key', keyType: 'COMPANY', companyId: 'company-a', currentUsage: 10, maxRequestsPerDay: 10, priority: 0 }),
  ];
  const candidates = ai.buildAiCandidateList(rows, null);
  assert.strictEqual(candidates[0].apiKey, 'own-key', 'own-company keys come before central keys');
  assert.ok(candidates.some((candidate) => candidate.apiKey === 'central-key'));
  assert.ok(!candidates.some((candidate) => candidate.apiKey === 'exhausted-key'), 'exhausted keys are skipped');

  const googleRows = [mockAiRow({
    id: 'google-key',
    provider: 'GOOGLE',
    apiKey: 'AIza-secret-key',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    companyId: 'google-co',
    keyType: 'COMPANY',
    aiModelConfigs: [{ modelName: 'gemini-2.0-flash' }],
  })];
  const googlePrisma = makePrisma({ rows: googleRows, createdAt: new Date() });
  googlePrisma.wallet.companyId = 'google-co';
  let capturedUrl = '';
  let capturedHeaders = null;
  const result = await withFetch(
    async (url, options) => {
      capturedUrl = String(url);
      capturedHeaders = options?.headers || {};
      return jsonResponse({ candidates: [{ content: { parts: [{ text: '{"title":"ok"}' }] } }] });
    },
    () => ai.runMarketplaceAiCompletion({ companyId: 'google-co', system: 's', user: 'u' }, googlePrisma)
  );
  assert.strictEqual(result.modelUsed, 'gemini-2.0-flash');
  assert.ok(!capturedUrl.includes('AIza-secret-key'), 'Google key is not placed in the URL');
  assert.ok(!capturedUrl.includes('?key='), 'Google URL has no key query parameter');
  assert.strictEqual(capturedHeaders['x-goog-api-key'], 'AIza-secret-key');

  const failingRows = [mockAiRow({ apiKey: 'secret-failing-key', companyId: 'fail-co' })];
  const failPrisma = makePrisma({ rows: failingRows, createdAt: new Date() });
  failPrisma.wallet.companyId = 'fail-co';
  const originalConsoleError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args.join(' '));
  try {
    await withFetch(
      async () => jsonResponse({ error: { message: 'bad' } }, 500),
      async () => {
        await assert.rejects(
          () => ai.runMarketplaceAiCompletion({ companyId: 'fail-co', system: 's', user: 'u' }, failPrisma),
          (err) => err.statusCode === 502 && err.message === 'تعذر الاتصال بمزود الذكاء الاصطناعي. حاول مرة أخرى.'
        );
      }
    );
  } finally {
    console.error = originalConsoleError;
  }
  assert.ok(logs.length > 0, 'technical error is logged');
  assert.ok(logs.every((line) => !line.includes('secret-failing-key')), 'technical log never contains the API key');
}

async function testImageStudio() {
  let fetchCalled = false;
  const free = await withFetch(
    async () => {
      fetchCalled = true;
      throw new Error('network should not be called');
    },
    () => ai.generateImageBriefAndAsset({ companyId: 'img-free-co', action: 'remove_bg', removalMode: 'standard' }, null)
  );
  assert.strictEqual(free.artDirection, null);
  assert.deepStrictEqual(free.images, []);
  assert.strictEqual(free.creditsUsed, 0);
  assert.strictEqual(fetchCalled, false, 'free remove_bg does not call any AI');

  await assert.rejects(
    () => ai.generateImageBriefAndAsset({ companyId: 'img-val-co', action: 'image_to_image' }, null),
    (err) => err.statusCode === 400 && err.message === 'ارفع صورة المنتج أولاً.'
  );
  await assert.rejects(
    () => ai.generateImageBriefAndAsset({ companyId: 'img-val-co', action: 'text_to_image', prompt: '' }, null),
    (err) => err.statusCode === 400
  );

  let capturedBody = null;
  const paid = await withImageGenerator(
    async (req, res) => {
      capturedBody = req.body;
      res.status(200).json({ success: true, data: { images: ['/uploads/ai-images/img-paid-co/1.png'], model: 'test-model' } });
    },
    () => ai.generateImageBriefAndAsset({
      companyId: 'img-paid-co',
      action: 'image_to_image',
      imageDataUrl: 'data:image/png;base64,AAAA',
      style: 'Main Hero',
    }, null)
  );
  assert.strictEqual(paid.artDirection, null);
  assert.deepStrictEqual(paid.images, ['/uploads/ai-images/img-paid-co/1.png']);
  assert.strictEqual(paid.creditsUsed, 3);
  assert.strictEqual(paid.modelUsed, 'test-model');
  assert.strictEqual(paid.wallet.balance, 27);
  assert.strictEqual(capturedBody.aspectRatio, '1:1');
  assert.strictEqual(capturedBody.productImage, 'data:image/png;base64,AAAA');
  assert.ok(/Do not add any text/i.test(capturedBody.prompt), 'English prompt asks for no added text');

  await assert.rejects(
    () => withImageGenerator(
      async (req, res) => {
        res.status(200).json({ success: true, data: { images: [], model: 'test-model' } });
      },
      () => ai.generateImageBriefAndAsset({
        companyId: 'img-empty-co',
        action: 'image_to_image',
        imageDataUrl: 'data:image/png;base64,AAAA',
      }, null)
    ),
    (err) => err.statusCode === 502
  );
  const emptyWallet = await ai.getWalletSummary('img-empty-co', null);
  assert.strictEqual(emptyWallet.wallet.balance, 30, 'no images produced charges nothing');

  await assert.rejects(
    () => withImageGenerator(
      async (req, res) => {
        res.status(429).json({ success: false, message: 'daily limit' });
      },
      () => ai.generateImageBriefAndAsset({
        companyId: 'img-limited-co',
        action: 'image_to_image',
        imageDataUrl: 'data:image/png;base64,AAAA',
      }, null)
    ),
    (err) => err.statusCode === 429
  );

  let active = 0;
  let maxActive = 0;
  let packCalls = 0;
  const pack = await withImageGenerator(
    async (req, res) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      packCalls += 1;
      const callId = packCalls;
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      res.status(200).json({ success: true, data: { images: [`/uploads/ai-images/pack/${callId}.png`], model: 'test-model' } });
    },
    () => ai.generateImageBriefAndAsset({
      companyId: 'img-pack-co',
      action: 'pack5',
      imageDataUrl: 'data:image/png;base64,AAAA',
    }, null)
  );
  assert.strictEqual(packCalls, 5);
  assert.ok(maxActive <= 2, 'pack5 generates at most two images at once');
  assert.strictEqual(pack.images.length, 5);
  assert.strictEqual(pack.creditsUsed, 15);
  assert.strictEqual(pack.wallet.balance, 15);
}

async function runTests() {
  await testMonthlyRefill();
  await testAtomicCredits();
  await testAiParsingAndNormalization();
  await testCompletionCandidatesAndGoogleHeader();
  await testImageStudio();
  console.log('ALL MARKETPLACE HUB AI FIX TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
