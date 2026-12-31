/**
 * اختبارات facebookSystemUserTokenService — منطق الأولوية والوضعين والتدهور الآمن
 */

jest.mock("axios");
jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(),
}));

const axios = require("axios");
const { getSharedPrismaClient } = require("../../services/sharedDatabase");
const {
  encryptField,
  decryptField,
} = require("../../utils/fieldEncryption");
const {
  saveSystemUserToken,
  clearSystemUserToken,
  getSystemUserTokenStatus,
  resolveEffectiveSystemUserToken,
  resolveSystemUserPageToken,
  resolveSystemUserDirectToken,
  resolvePageAccessTokenWithSystemUser,
  invalidateSystemUserTokenCache,
} = require("../../services/facebookSystemUserTokenService");

const COMPANY_ID = "company_test_123";

const buildRow = (overrides = {}) => ({
  id: "row-1",
  companyId: COMPANY_ID,
  scope: "TENANT",
  label: null,
  tokenEncrypted: encryptField("EAAfakeSystemUserTokenForTests123456"),
  tokenLast4: "3456",
  businessId: null,
  appId: null,
  appKey: null,
  scopes: null,
  mode: "FALLBACK",
  isActive: true,
  priority: 100,
  updatedAt: new Date().toISOString(),
  ...overrides,
});

describe("facebookSystemUserTokenService", () => {
  let queryResults;
  let executedStatements;

  beforeAll(() => {
    process.env.DATA_ENCRYPTION_KEY = "test-data-encryption-key";
  });

  beforeEach(() => {
    jest.clearAllMocks();
    invalidateSystemUserTokenCache();

    // سكب توكن الصفحة من توكن السيستم يوزر: GET /{pageId}?fields=access_token
    axios.get.mockImplementation(async (url) => {
      if (url.includes('/me')) {
        return { data: { id: 'su-100', name: 'MaxP System User' } };
      }
      return { data: { access_token: 'EAAmintedPageTokenXYZ' } };
    });

    queryResults = { tenantRows: [], centralRows: [] };
    executedStatements = [];

    const prisma = {
      $queryRawUnsafe: jest.fn(async (sql) => {
        if (sql.includes("IS NULL")) return queryResults.centralRows;
        return queryResults.tenantRows;
      }),
      $executeRawUnsafe: jest.fn(async (sql) => {
        executedStatements.push(sql);
        return 1;
      }),
    };
    getSharedPrismaClient.mockReturnValue(prisma);
  });

  test("tenant token wins over central (ai_keys-style priority)", async () => {
    queryResults.tenantRows = [buildRow({ tokenEncrypted: encryptField("EAAtenantToken") })];
    queryResults.centralRows = [
      buildRow({ id: "row-central", companyId: null, scope: "CENTRAL", tokenEncrypted: encryptField("EAAcentralToken") }),
    ];

    const effective = await resolveEffectiveSystemUserToken(COMPANY_ID);

    expect(effective).not.toBeNull();
    expect(effective.token).toBe("EAAtenantToken");
    expect(effective.scope).toBe("TENANT");
  });

  test("falls back to central when no tenant token exists", async () => {
    queryResults.tenantRows = [];
    queryResults.centralRows = [
      buildRow({ id: "row-central", companyId: null, scope: "CENTRAL", tokenEncrypted: encryptField("EAAcentralToken") }),
    ];

    const effective = await resolveEffectiveSystemUserToken(COMPANY_ID);

    expect(effective).not.toBeNull();
    expect(effective.token).toBe("EAAcentralToken");
    expect(effective.scope).toBe("CENTRAL");
  });

  test("FALLBACK mode: minted page token used only when page token is missing", async () => {
    queryResults.tenantRows = [buildRow({ mode: "FALLBACK", tokenEncrypted: encryptField("EAAsystemUser") })];

    const withPageToken = await resolveSystemUserPageToken({
      pageId: "page-1",
      companyId: COMPANY_ID,
      pageAccessToken: "EAAexistingPageToken",
    });
    expect(withPageToken).toBeNull();

    const withoutPageToken = await resolveSystemUserPageToken({
      pageId: "page-1",
      companyId: COMPANY_ID,
      pageAccessToken: null,
    });
    expect(withoutPageToken).toBe("EAAmintedPageTokenXYZ");
  });

  test("PRIMARY mode: minted page token overrides an existing page token", async () => {
    queryResults.tenantRows = [buildRow({ mode: "PRIMARY", tokenEncrypted: encryptField("EAAsystemUser") })];

    const override = await resolveSystemUserPageToken({
      pageId: "page-1",
      companyId: COMPANY_ID,
      pageAccessToken: "EAAexistingPageToken",
    });
    expect(override).toBe("EAAmintedPageTokenXYZ");
  });

  test("mint failure (page not assigned) degrades to null silently", async () => {
    queryResults.tenantRows = [buildRow({ mode: "PRIMARY", tokenEncrypted: encryptField("EAAsystemUser") })];
    axios.get.mockRejectedValue({
      response: { data: { error: { code: 190, message: "Invalid OAuth 2.0 Access Token" } } },
    });

    const result = await resolveSystemUserPageToken({
      pageId: "page-unassigned",
      companyId: COMPANY_ID,
      pageAccessToken: null,
    });
    expect(result).toBeNull();
  });

  test("graceful degradation: DB failures never throw to callers", async () => {
    getSharedPrismaClient.mockReturnValue({
      $queryRawUnsafe: jest.fn(async () => {
        throw new Error("connection refused");
      }),
      $executeRawUnsafe: jest.fn(),
    });

    await expect(resolveEffectiveSystemUserToken(COMPANY_ID)).resolves.toBeNull();
    await expect(
      resolveSystemUserPageToken({ pageId: "p", companyId: COMPANY_ID, pageAccessToken: null }),
    ).resolves.toBeNull();
  });

  test("save validates against Graph, encrypts at rest, and deactivates previous rows", async () => {
    axios.get.mockImplementation(async (url) => {
      if (url.includes("/me/permissions")) {
        return { data: { data: [{ permission: "pages_messaging" }, { permission: "pages_show_list" }] } };
      }
      return { data: { id: "su-100", name: "MaxP System User" } };
    });

    const saved = await saveSystemUserToken({
      companyId: COMPANY_ID,
      scope: "TENANT",
      token: "  EAAfreshSystemUserTokenAbCdEf9999  ",
      mode: "PRIMARY",
      label: "الأساسي",
    });

    expect(saved.scope).toBe("TENANT");
    expect(saved.mode).toBe("PRIMARY");
    expect(saved.identity).toEqual({ id: "su-100", name: "MaxP System User" });
    expect(saved.permissions).toEqual(["pages_messaging", "pages_show_list"]);

    // بيان التعطيل ثم بيان الإدراج
    expect(executedStatements.length).toBeGreaterThanOrEqual(2);
    expect(executedStatements[0]).toContain("UPDATE");
    expect(executedStatements[1]).toContain("INSERT INTO");

    // التقاط وسائط الإدراج: التوكن مشفّر + آخر 4 محارف صريحة
    // (الفهرس 0 هو نص SQL نفسه، ثم المعاملات $1..$13 بالترتيب)
    const prisma = getSharedPrismaClient();
    const insertCall = prisma.$executeRawUnsafe.mock.calls[1];
    const insertedEncrypted = insertCall[5];
    expect(insertedEncrypted.startsWith("enc:v1:")).toBe(true);
    expect(decryptField(insertedEncrypted)).toBe("EAAfreshSystemUserTokenAbCdEf9999");
    expect(insertCall[6]).toBe("9999"); // tokenLast4
  });

  test("save rejects invalid tokens (Graph code 190) without touching the DB", async () => {
    axios.get.mockRejectedValue({
      response: { data: { error: { code: 190, message: "Invalid OAuth access token" } } },
    });

    await expect(
      saveSystemUserToken({
        companyId: COMPANY_ID,
        token: "EAAinvalidTokenXXXXXXXXXXXX",
      }),
    ).rejects.toThrow("INVALID_TOKEN");

    expect(executedStatements).toHaveLength(0);
  });

  test("clear deactivates the tenant scope and reports the count", async () => {
    const result = await clearSystemUserToken({ companyId: COMPANY_ID, scope: "TENANT" });

    expect(result.cleared).toBe(1);
    expect(executedStatements[0]).toContain("UPDATE");
    expect(executedStatements[0]).toContain("TENANT");
  });

  test("status masks secrets and reports the effective source", async () => {
    queryResults.tenantRows = [buildRow({ mode: "PRIMARY" })];

    const status = await getSystemUserTokenStatus(COMPANY_ID);

    expect(status.tenant).not.toBeNull();
    expect(status.tenant.mode).toBe("PRIMARY");
    expect(status.tenant.tokenLast4).toBe("3456");
    expect(status.tenant.tokenEncrypted).toBeUndefined();
    expect(status.effective).toEqual({ source: "TENANT", mode: "PRIMARY" });
  });

  test("resolveSystemUserDirectToken respects PRIMARY, FALLBACK, and graceful degradation", async () => {
    queryResults.tenantRows = [buildRow({ mode: "FALLBACK", tokenEncrypted: encryptField("EAAsystemDirect") })];

    expect(await resolveSystemUserDirectToken(COMPANY_ID, "EAAexistingAdsToken")).toBe("EAAexistingAdsToken");
    expect(await resolveSystemUserDirectToken(COMPANY_ID, null)).toBe("EAAsystemDirect");

    invalidateSystemUserTokenCache();
    queryResults.tenantRows = [buildRow({ mode: "PRIMARY", tokenEncrypted: encryptField("EAAsystemDirect") })];

    expect(await resolveSystemUserDirectToken(COMPANY_ID, "EAAexistingAdsToken")).toBe("EAAsystemDirect");
    expect(await resolveSystemUserDirectToken(null, "EAAexistingAdsToken")).toBe("EAAexistingAdsToken");

    invalidateSystemUserTokenCache();
    getSharedPrismaClient.mockReturnValue({
      $queryRawUnsafe: jest.fn(async () => {
        throw new Error("db down");
      }),
      $executeRawUnsafe: jest.fn(),
    });
    expect(await resolveSystemUserDirectToken(COMPANY_ID, "EAAexistingAdsToken")).toBe("EAAexistingAdsToken");
  });

  test("resolvePageAccessTokenWithSystemUser falls back cleanly to page.pageAccessToken", async () => {
    queryResults.tenantRows = [buildRow({ mode: "PRIMARY", tokenEncrypted: encryptField("EAAsystemUser") })];

    const primaryToken = await resolvePageAccessTokenWithSystemUser({
      pageId: "page-1",
      companyId: COMPANY_ID,
      pageAccessToken: "EAAstoredPageToken",
    });
    expect(primaryToken).toBe("EAAmintedPageTokenXYZ");

    invalidateSystemUserTokenCache();
    axios.get.mockRejectedValue(new Error("page not assigned"));
    const fallbackOnMintErr = await resolvePageAccessTokenWithSystemUser({
      pageId: "page-2",
      companyId: COMPANY_ID,
      pageAccessToken: "EAAstoredPageToken",
    });
    expect(fallbackOnMintErr).toBe("EAAstoredPageToken");
    expect(await resolvePageAccessTokenWithSystemUser(null)).toBeNull();
  });

  test("complementary FALLBACK: System User with required scope beats weak Page OAuth fallback, while respecting dedicated tokens", async () => {
    queryResults.tenantRows = [
      buildRow({
        mode: "FALLBACK",
        tokenEncrypted: encryptField("EAAsystemWithAds"),
        scopes: JSON.stringify(["pages_show_list", "ads_read", "ads_management"]),
      }),
    ];

    // 1) No dedicated ads/pixel token, only weak Page user token → System User fills the gap!
    const filled = await resolveSystemUserDirectToken(COMPANY_ID, null, {
      dedicatedToken: null,
      weakFallbackToken: "EAApageOnlyUserToken",
      requiredScopes: ["ads_management", "ads_read"],
    });
    expect(filled).toBe("EAAsystemWithAds");

    // 2) Dedicated ads/pixel token exists → keeps dedicated token in FALLBACK mode
    const keptDedicated = await resolveSystemUserDirectToken(COMPANY_ID, null, {
      dedicatedToken: "EAAdedicatedAdsToken",
      weakFallbackToken: "EAApageOnlyUserToken",
      requiredScopes: ["ads_management", "ads_read"],
    });
    expect(keptDedicated).toBe("EAAdedicatedAdsToken");

    // 3) System User lacks required scope (e.g. catalog_management) → does NOT override weak fallback
    const skippedMissingScope = await resolveSystemUserDirectToken(COMPANY_ID, null, {
      dedicatedToken: null,
      weakFallbackToken: "EAApageOnlyUserToken",
      requiredScopes: ["catalog_management"],
    });
    expect(skippedMissingScope).toBe("EAApageOnlyUserToken");
  });

  test("multi-app slots (primary + growth + standalone) coexist and failover by active app and required scopes", async () => {
    const prisma = getSharedPrismaClient();
    prisma.facebookApp = {
      findMany: jest.fn(async () => [
        {
          key: "primary",
          appId: "111111111111111",
          appSecretRef: "TEST_PRIMARY_SECRET",
          isActive: true,
          isDefaultForSignup: true,
        },
        {
          key: "growth",
          appId: "222222222222222",
          appSecretRef: "TEST_GROWTH_SECRET",
          isActive: true,
          isDefaultForSignup: false,
        },
      ]),
    };
    process.env.TEST_PRIMARY_SECRET = "real_primary_secret_value_abc";
    process.env.TEST_GROWTH_SECRET = "real_growth_secret_value_xyz";

    // Primary token only has Page scopes; Growth backup token has Ads scopes
    queryResults.tenantRows = [
      buildRow({
        id: "tok-primary",
        appKey: "primary",
        tokenEncrypted: encryptField("EAAprimaryPageOnlyToken"),
        scopes: JSON.stringify(["pages_show_list", "pages_messaging"]),
      }),
      buildRow({
        id: "tok-growth",
        appKey: "growth",
        tokenEncrypted: encryptField("EAAgrowthAdsBackupToken"),
        scopes: JSON.stringify(["ads_management", "ads_read", "business_management"]),
      }),
      buildRow({
        id: "tok-standalone",
        appKey: "standalone",
        tokenEncrypted: encryptField("EAAstandaloneToken"),
        scopes: JSON.stringify(["ads_read"]),
      }),
    ];

    invalidateSystemUserTokenCache();

    // Unfiltered prefers active app (primary)
    const general = await resolveEffectiveSystemUserToken(COMPANY_ID);
    expect(general.token).toBe("EAAprimaryPageOnlyToken");
    expect(general.appKey).toBe("primary");

    // Ads request automatically fails over to growth backup token that holds ads_management
    const forAds = await resolveEffectiveSystemUserToken(COMPANY_ID, {
      requiredScopes: ["ads_management", "ads_read"],
    });
    expect(forAds.token).toBe("EAAgrowthAdsBackupToken");
    expect(forAds.appKey).toBe("growth");

    // Save into growth slot only deactivates growth, not primary
    axios.get.mockImplementation(async (url) => {
      if (url.includes("/me/permissions")) return { data: { data: [{ permission: "ads_management" }] } };
      if (url.includes("/app")) return { data: { id: "222222222222222", name: "Growth" } };
      return { data: { id: "su-growth", name: "Growth SU" } };
    });
    await saveSystemUserToken({
      companyId: COMPANY_ID,
      token: "EAAnewGrowthBackupToken1234567890",
      appKey: "growth",
    });
    expect(executedStatements[0]).toContain('LOWER("appKey") = $2');

    delete process.env.TEST_PRIMARY_SECRET;
    delete process.env.TEST_GROWTH_SECRET;
  });

  test("app-less mode (0 configured Meta apps) prefers standalone token and syncs ad accounts without duplicating raw token", async () => {
    const prisma = getSharedPrismaClient();
    prisma.facebookApp = {
      findMany: jest.fn(async () => [
        { key: "primary", appId: "111", appSecretRef: "MISSING_SECRET_1", isActive: false },
        { key: "growth", appId: "222", appSecretRef: "MISSING_SECRET_2", isActive: false },
      ]),
    };
    const upserts = [];
    prisma.facebookAdAccount = {
      findMany: jest.fn(async () => []),
      upsert: jest.fn(async (args) => {
        upserts.push(args);
        return { id: "ad-row-1", isActive: args.create.isActive };
      }),
    };

    queryResults.tenantRows = [
      buildRow({
        id: "tok-primary",
        appKey: "primary",
        tokenEncrypted: encryptField("EAAprimaryToken"),
        scopes: JSON.stringify(["ads_management", "ads_read"]),
      }),
      buildRow({
        id: "tok-standalone",
        appKey: "standalone",
        tokenEncrypted: encryptField("EAAstandaloneAdsToken9999"),
        tokenLast4: "9999",
        scopes: JSON.stringify(["ads_management", "ads_read"]),
      }),
    ];

    invalidateSystemUserTokenCache();

    const status = await getSystemUserTokenStatus(COMPANY_ID);
    expect(status.appsContext.hasConfiguredApps).toBe(false);
    expect(status.tenant.appKey).toBe("standalone");
    expect(status.tenantTokens).toHaveLength(2);

    axios.get.mockResolvedValueOnce({
      data: {
        data: [
          {
            id: "act_555001",
            account_id: "555001",
            name: "Standalone Ads Account",
            currency: "EGP",
            timezone_name: "Africa/Cairo",
            account_status: 1,
          },
        ],
      },
    });

    const { syncAdAccountsForSystemUserToken } = require("../../services/facebookSystemUserTokenService");
    const synced = await syncAdAccountsForSystemUserToken(COMPANY_ID);

    expect(synced.syncedCount).toBe(1);
    expect(upserts).toHaveLength(1);
    expect(upserts[0].create.accessToken).toBeNull();
    expect(upserts[0].create.connectionSourceId).toBeNull();
    expect(upserts[0].create.isActive).toBe(true);
    expect(JSON.parse(upserts[0].create.settings)).toEqual(
      expect.objectContaining({
        syncSource: "system_user",
        systemUserAppKey: "standalone",
      }),
    );
  });

  test("multi-BM: keepExisting preserves parallel BM tokens, resolveSystemUserTokenById isolates tenants, and paginated sync tags each account with its owner token", async () => {
    const prisma = getSharedPrismaClient();
    const upserts = [];
    prisma.facebookAdAccount = {
      findMany: jest.fn(async () => []),
      upsert: jest.fn(async (args) => {
        upserts.push(args);
        return { id: `row-${args.create.accountId}`, isActive: args.create.isActive };
      }),
    };

    axios.get.mockImplementation(async (url) => {
      if (url.includes("/me/permissions")) {
        return { data: { data: [{ permission: "ads_management" }, { permission: "ads_read" }] } };
      }
      if (url.includes("/app")) return { data: { id: "999", name: "BM App" } };
      return { data: { id: "su-bm2", name: "BM 2 SU" } };
    });

    executedStatements.length = 0;
    await saveSystemUserToken({
      companyId: COMPANY_ID,
      token: "EAAsecondBusinessManagerToken2222",
      appKey: "standalone",
      label: "BM الخليج",
      keepExisting: true,
    });
    // keepExisting=true MUST NOT bulk-deactivate existing standalone tokens; it only deduplicates identical raw token
    expect(executedStatements.some((sql) => sql.includes('LOWER("appKey") = $2'))).toBe(false);
    expect(executedStatements.some((sql) => sql.includes("INSERT INTO"))).toBe(true);

    // Now simulate 2 active BM tokens stored for COMPANY_ID
    queryResults.tenantRows = [
      buildRow({
        id: "tok-bm-1",
        appKey: "standalone",
        label: "BM مصر",
        tokenEncrypted: encryptField("EAAbmEgyptToken1111"),
        tokenLast4: "1111",
        scopes: JSON.stringify(["ads_management", "ads_read"]),
      }),
      buildRow({
        id: "tok-bm-2",
        appKey: "standalone",
        label: "BM الخليج",
        tokenEncrypted: encryptField("EAAbmGulfToken2222"),
        tokenLast4: "2222",
        scopes: JSON.stringify(["ads_management", "ads_read"]),
      }),
    ];
    invalidateSystemUserTokenCache();

    const {
      resolveSystemUserTokenById,
      resolveAllActiveSystemUserTokens,
      syncAdAccountsForSystemUserToken,
    } = require("../../services/facebookSystemUserTokenService");

    const allActive = await resolveAllActiveSystemUserTokens(COMPANY_ID, {
      requiredScopes: ["ads_management", "ads_read"],
    });
    expect(allActive.map((t) => t.id)).toEqual(["tok-bm-1", "tok-bm-2"]);

    const resolvedBm2 = await resolveSystemUserTokenById(COMPANY_ID, "tok-bm-2");
    expect(resolvedBm2.token).toBe("EAAbmGulfToken2222");
    expect(resolvedBm2.label).toBe("BM الخليج");
    expect(await resolveSystemUserTokenById(COMPANY_ID, "unknown-id")).toBeNull();

    // Paginated /me/adaccounts for BM #1 (2 pages) + 1 page for BM #2
    axios.get.mockImplementation(async (url, config) => {
      if (url === "https://graph.facebook.com/next-page-bm1") {
        return {
          data: {
            data: [
              { id: "act_1002", account_id: "1002", name: "Egypt 2", currency: "EGP", account_status: 1 },
            ],
          },
        };
      }
      if (config?.params?.access_token === "EAAbmEgyptToken1111") {
        return {
          data: {
            data: [
              { id: "act_1001", account_id: "1001", name: "Egypt 1", currency: "EGP", account_status: 1 },
            ],
            paging: { next: "https://graph.facebook.com/next-page-bm1" },
          },
        };
      }
      if (config?.params?.access_token === "EAAbmGulfToken2222") {
        return {
          data: {
            data: [
              { id: "act_2001", account_id: "2001", name: "Gulf 1", currency: "SAR", account_status: 1 },
            ],
          },
        };
      }
      return { data: { data: [] } };
    });

    const synced = await syncAdAccountsForSystemUserToken(COMPANY_ID);
    expect(synced.syncedCount).toBe(3);
    expect(upserts).toHaveLength(3);

    const byAccId = Object.fromEntries(
      upserts.map((u) => [u.create.accountId, { accessToken: u.create.accessToken, settings: JSON.parse(u.create.settings) }]),
    );
    expect(byAccId["1001"].accessToken).toBeNull();
    expect(byAccId["1001"].settings.systemUserTokenId).toBe("tok-bm-1");
    expect(byAccId["1001"].settings.systemUserLabel).toBe("BM مصر");
    expect(byAccId["1002"].settings.systemUserTokenId).toBe("tok-bm-1");
    expect(byAccId["2001"].accessToken).toBeNull();
    expect(byAccId["2001"].settings.systemUserTokenId).toBe("tok-bm-2");
    expect(byAccId["2001"].settings.systemUserLabel).toBe("BM الخليج");
    expect(byAccId["2001"].settings.systemUserTokenLast4).toBe("2222");
  });
});
