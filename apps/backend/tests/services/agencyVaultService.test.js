'use strict';

process.env.DATA_ENCRYPTION_KEY = 'unit-test-vault-encryption-secret-key-2027';

const agencyVaultService = require('../../services/agencyVaultService');

function createInMemoryVaultPrisma() {
  const credentials = [];
  const requests = [];
  const activityLogs = [];

  const prisma = {
    _credentials: credentials,
    _requests: requests,
    _activityLogs: activityLogs,
    activityLog: {
      create: jest.fn(async ({ data }) => {
        activityLogs.push(data);
        return { id: `act_${activityLogs.length}`, ...data };
      }),
    },
    $executeRawUnsafe: jest.fn(async (sql, ...args) => {
      if (sql.includes('CREATE TABLE') || sql.includes('CREATE INDEX')) {
        return 0;
      }
      if (sql.includes('UPDATE "agency_vault_requests"') && sql.includes("FULFILLED")) {
        const [credId, reqId, companyId] = args;
        const req = requests.find((r) => r.id === reqId && r.companyId === companyId && r.status === 'PENDING');
        if (req) {
          req.status = 'FULFILLED';
          req.fulfilledCredentialId = credId;
          req.fulfilledAt = new Date();
          req.updatedAt = new Date();
        }
        return req ? 1 : 0;
      }
      if (sql.includes('UPDATE "agency_vault_credentials"') && sql.includes('"usageCount"')) {
        const [usedBy, purpose, id, companyId] = args;
        const row = credentials.find((c) => c.id === id && c.companyId === companyId);
        if (row) {
          row.usageCount = Number(row.usageCount || 0) + 1;
          row.lastUsedAt = new Date();
          row.lastUsedBy = usedBy;
          row.lastUsedPurpose = purpose;
          row.updatedAt = new Date();
        }
        return row ? 1 : 0;
      }
      return 0;
    }),
    $queryRawUnsafe: jest.fn(async (sql, ...args) => {
      // expireStaleCredentials
      if (sql.includes('UPDATE "agency_vault_credentials"') && sql.includes("SET \"status\" = 'EXPIRED'") && sql.includes('"expiresAt" <= CURRENT_TIMESTAMP')) {
        const [companyId] = args;
        const now = Date.now();
        const expired = [];
        for (const row of credentials) {
          if (
            row.companyId === companyId &&
            row.status === 'ACTIVE' &&
            row.expiresAt &&
            new Date(row.expiresAt).getTime() <= now
          ) {
            row.status = 'EXPIRED';
            row.updatedAt = new Date();
            expired.push({ ...row });
          }
        }
        return expired;
      }

      // createVaultEntry
      if (sql.includes('INSERT INTO "agency_vault_credentials"')) {
        const [
          id,
          companyId,
          clientId,
          clientName,
          label,
          credentialType,
          username,
          targetUrl,
          secretEncrypted,
          secretMasked,
          secretLast4,
          expiresAt,
          createdBy,
          createdByName,
        ] = args;
        const now = new Date();
        const row = {
          id,
          companyId,
          clientId,
          clientName,
          label,
          credentialType,
          username,
          targetUrl,
          secretEncrypted,
          secretMasked,
          secretLast4,
          status: 'ACTIVE',
          expiresAt,
          usageCount: 0,
          lastUsedAt: null,
          lastUsedBy: null,
          lastUsedPurpose: null,
          lastError: null,
          lastErrorAt: null,
          createdBy,
          createdByName,
          revokedAt: null,
          revokedBy: null,
          revokedReason: null,
          createdAt: now,
          updatedAt: now,
        };
        credentials.push(row);
        const pub = { ...row };
        delete pub.secretEncrypted;
        delete pub.secretLast4;
        return [pub];
      }

      // revokeVaultEntry
      if (sql.includes('UPDATE "agency_vault_credentials"') && sql.includes("SET \"status\" = 'REVOKED'")) {
        const [revokedBy, revokedReason, id, companyId] = args;
        const row = credentials.find((c) => c.id === id && c.companyId === companyId);
        if (!row) return [];
        row.status = 'REVOKED';
        row.revokedAt = new Date();
        row.revokedBy = revokedBy;
        row.revokedReason = revokedReason;
        row.updatedAt = new Date();
        const pub = { ...row };
        delete pub.secretEncrypted;
        return [pub];
      }

      // markVaultCredentialFailure
      if (sql.includes('UPDATE "agency_vault_credentials"') && sql.includes('"lastError" = $2')) {
        const [nextStatus, cleanErr, id, companyId] = args;
        const row = credentials.find((c) => c.id === id && c.companyId === companyId && c.status !== 'REVOKED');
        if (!row) return [];
        row.status = nextStatus;
        row.lastError = cleanErr;
        row.lastErrorAt = new Date();
        row.updatedAt = new Date();
        const pub = { ...row };
        delete pub.secretEncrypted;
        return [pub];
      }

      // createVaultRequest
      if (sql.includes('INSERT INTO "agency_vault_requests"')) {
        const [
          id,
          companyId,
          clientId,
          clientName,
          label,
          credentialType,
          reason,
          requestedByAgent,
          requestedByUserId,
        ] = args;
        const now = new Date();
        const row = {
          id,
          companyId,
          clientId,
          clientName,
          label,
          credentialType,
          reason,
          requestedByAgent,
          requestedByUserId,
          status: 'PENDING',
          fulfilledCredentialId: null,
          fulfilledAt: null,
          createdAt: now,
          updatedAt: now,
        };
        requests.push(row);
        return [{ ...row }];
      }

      // cancelVaultRequest
      if (sql.includes('UPDATE "agency_vault_requests"') && sql.includes("CANCELLED")) {
        const [id, companyId] = args;
        const row = requests.find((r) => r.id === id && r.companyId === companyId);
        if (!row) return [];
        row.status = 'CANCELLED';
        row.updatedAt = new Date();
        return [{ ...row }];
      }

      // listVaultRequests
      if (sql.includes('FROM "agency_vault_requests"')) {
        const [companyId, status] = args;
        return requests
          .filter((r) => r.companyId === companyId && (!status || r.status === status))
          .map((r) => ({ ...r }));
      }

      // resolveSecretForInternalUse or resolveAllActiveVaultMetaTokens (selects secretEncrypted)
      if (sql.includes('FROM "agency_vault_credentials"') && sql.includes('"secretEncrypted"')) {
        const now = Date.now();
        const isLive = (c) =>
          c.status === 'ACTIVE' && (!c.expiresAt || new Date(c.expiresAt).getTime() > now);

        if (sql.includes('WHERE "id" = $1 AND "companyId" = $2')) {
          const [id, companyId] = args;
          const hit = credentials.find((c) => c.id === id && c.companyId === companyId && isLive(c));
          return hit ? [{ ...hit }] : [];
        }
        if (sql.includes('"clientId" = $3')) {
          const [companyId, credType, clientId] = args;
          const hits = credentials
            .filter(
              (c) =>
                c.companyId === companyId &&
                c.credentialType === credType &&
                c.clientId === clientId &&
                isLive(c),
            )
            .sort((a, b) => b.createdAt - a.createdAt);
          return hits.slice(0, 1).map((h) => ({ ...h }));
        }
        if (sql.includes('"clientId" IS NULL')) {
          const [companyId, credType] = args;
          const hits = credentials
            .filter(
              (c) =>
                c.companyId === companyId &&
                c.credentialType === credType &&
                !c.clientId &&
                isLive(c),
            )
            .sort((a, b) => b.createdAt - a.createdAt);
          return hits.slice(0, 1).map((h) => ({ ...h }));
        }
        // resolveAllActiveVaultMetaTokens
        const [companyId] = args;
        return credentials
          .filter(
            (c) =>
              c.companyId === companyId &&
              c.credentialType === 'META_ACCESS_TOKEN' &&
              isLive(c),
          )
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((h) => ({ ...h }));
      }

      // listVaultEntries (NEVER selects secretEncrypted)
      if (sql.includes('FROM "agency_vault_credentials"')) {
        const companyId = args[0];
        let rows = credentials.filter((c) => c.companyId === companyId);
        if (sql.includes('"status" != \'REVOKED\'')) {
          rows = rows.filter((c) => c.status !== 'REVOKED');
        }
        return rows.map((c) => {
          const pub = { ...c };
          delete pub.secretEncrypted;
          delete pub.secretLast4;
          return pub;
        });
      }

      return [];
    }),
  };

  return prisma;
}

describe('agencyVaultService', () => {
  beforeEach(() => {
    agencyVaultService.resetSchemaStateForTests();
  });

  test('maskSecret hides short values and masks tokens safely', () => {
    expect(agencyVaultService.maskSecret('')).toBe('••••');
    expect(agencyVaultService.maskSecret('123456')).toBe('••••');
    expect(agencyVaultService.maskSecret('MyPass@2027')).toBe('••••');
    expect(agencyVaultService.maskSecret('EAABwzLixnjYBAZB4x12345678909xK2')).toBe('EAA••••9xK2');
  });

  test('isMetaAuthExpiredError identifies OAuth/190 expiry errors accurately', () => {
    expect(agencyVaultService.isMetaAuthExpiredError({ code: 190, message: 'Invalid OAuth access token' })).toBe(true);
    expect(agencyVaultService.isMetaAuthExpiredError('Error validating access token: Session has expired')).toBe(true);
    expect(agencyVaultService.isMetaAuthExpiredError({ error: { code: 102 } })).toBe(true);
    expect(agencyVaultService.isMetaAuthExpiredError('Rate limit exceeded temporarily')).toBe(false);
    // Meta files most refusals under this type, also a budget that is too low.
    expect(
      agencyVaultService.isMetaAuthExpiredError({ error: { code: 100, type: 'OAuthException', message: 'Invalid parameter' } }),
    ).toBe(false);
  });

  test('encrypts at rest, never leaks plaintext on create/list, resolves client-first then agency fallback, and audits usage', async () => {
    const prisma = createInMemoryVaultPrisma();
    const companyId = 'comp_agency_1';
    const agencySecret = 'EAAG_AGENCY_WIDE_TOKEN_SUPER_SECRET_1111';
    const clientSecret = 'EAAG_CLIENT_SWAN_TOKEN_SUPER_SECRET_9999';

    // 1. Agent creates a pending request
    const req = await agencyVaultService.createVaultRequest(companyId, {
      label: 'توكن BM الخاص بالوكالة',
      credentialType: 'META_ACCESS_TOKEN',
      reason: 'لمزامنة صرف عملاء الوكالة تلقائيًا',
      agentName: 'ريم — مديرة الوكالة',
      prisma,
    });
    expect(req.status).toBe('PENDING');
    expect(req.secureInputUrl).toBe(`/agency?tab=settings&vaultRequest=${req.id}`);

    // 2. Manager fulfills request with encrypted agency-wide token
    const agencyEntry = await agencyVaultService.createVaultEntry(companyId, {
      label: 'توكن BM الخاص بالوكالة',
      credentialType: 'META_ACCESS_TOKEN',
      secret: agencySecret,
      requestId: req.id,
      actorUserId: 'user_owner',
      actorName: 'المدير',
      prisma,
    });

    expect(agencyEntry.secretMasked).toBe('EAA••••1111');
    expect(agencyEntry.secretEncrypted).toBeUndefined();
    expect(JSON.stringify(agencyEntry)).not.toContain(agencySecret);
    expect(prisma._credentials[0].secretEncrypted).toMatch(/^enc:v1:/);
    expect(prisma._credentials[0].secretEncrypted).not.toContain(agencySecret);
    expect(prisma._requests[0].status).toBe('FULFILLED');

    // 3. Manager also saves a client-specific token
    const clientEntry = await agencyVaultService.createVaultEntry(companyId, {
      label: 'توكن ميتا لعميل سوان',
      credentialType: 'META_ACCESS_TOKEN',
      secret: clientSecret,
      clientId: 'client_swan',
      clientName: 'Swan',
      actorUserId: 'user_owner',
      actorName: 'المدير',
      prisma,
    });
    expect(clientEntry.scope).toBe('CLIENT');
    expect(clientEntry.secretMasked).toBe('EAA••••9999');

    // 4. List entries must never contain raw secrets
    const listed = await agencyVaultService.listVaultEntries(companyId, { prisma });
    expect(listed).toHaveLength(2);
    expect(JSON.stringify(listed)).not.toContain(agencySecret);
    expect(JSON.stringify(listed)).not.toContain(clientSecret);

    // 5. Client-scoped resolution picks Swan's token first
    const swanResolved = await agencyVaultService.resolveSecretForInternalUse(companyId, {
      credentialType: 'META_ACCESS_TOKEN',
      clientId: 'client_swan',
      purpose: 'sync_client_meta_spend',
      actorUserId: 'user_owner',
      prisma,
    });
    expect(swanResolved.secret).toBe(clientSecret);
    expect(swanResolved.id).toBe(clientEntry.id);

    // 6. Another client without its own token falls back to agency-wide token
    const otherResolved = await agencyVaultService.resolveSecretForInternalUse(companyId, {
      credentialType: 'META_ACCESS_TOKEN',
      clientId: 'client_other',
      purpose: 'sync_client_meta_spend',
      prisma,
    });
    expect(otherResolved.secret).toBe(agencySecret);
    expect(otherResolved.id).toBe(agencyEntry.id);

    // 7. Usage counters & audit logs recorded without exposing plaintext secrets
    expect(prisma._credentials[0].usageCount).toBe(1);
    expect(prisma._credentials[1].usageCount).toBe(1);
    const usedLogs = prisma._activityLogs.filter((l) => l.action === 'VAULT_CREDENTIAL_USED');
    expect(usedLogs).toHaveLength(2);
    expect(JSON.stringify(prisma._activityLogs)).not.toContain(agencySecret);
    expect(JSON.stringify(prisma._activityLogs)).not.toContain(clientSecret);
  });

  test('auto-expires past expiresAt, marks auth failures as EXPIRED, and honors 1-click revoke', async () => {
    const prisma = createInMemoryVaultPrisma();
    const companyId = 'comp_agency_2';

    const entry = await agencyVaultService.createVaultEntry(companyId, {
      label: 'توكن مؤقت',
      credentialType: 'META_ACCESS_TOKEN',
      secret: 'EAAG_TEMP_TOKEN_SECRET_VALUE_4321',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      prisma,
    });

    // Simulate expiry passing
    prisma._credentials[0].expiresAt = new Date(Date.now() - 5_000);
    const resolvedExpired = await agencyVaultService.resolveSecretForInternalUse(companyId, {
      credentialType: 'META_ACCESS_TOKEN',
      prisma,
    });
    expect(resolvedExpired).toBeNull();
    expect(prisma._credentials[0].status).toBe('EXPIRED');
    expect(prisma._activityLogs.some((l) => l.action === 'VAULT_CREDENTIAL_EXPIRED')).toBe(true);

    // Second entry: failure detection on Meta 190 marks EXPIRED with alert
    const entry2 = await agencyVaultService.createVaultEntry(companyId, {
      label: 'توكن عميل 2',
      credentialType: 'META_ACCESS_TOKEN',
      secret: 'EAAG_SECOND_TOKEN_SECRET_VALUE_7777',
      prisma,
    });
    const failed = await agencyVaultService.markVaultCredentialFailure(companyId, entry2.id, {
      errorMessage: 'Error validating access token: Session has expired',
      isAuthExpired: true,
      prisma,
    });
    expect(failed.status).toBe('EXPIRED');
    expect(failed.lastError).toContain('Session has expired');
    expect(
      await agencyVaultService.resolveSecretForInternalUse(companyId, {
        credentialId: entry2.id,
        prisma,
      }),
    ).toBeNull();

    // Third entry: 1-click revoke stops internal resolution immediately
    const entry3 = await agencyVaultService.createVaultEntry(companyId, {
      label: 'توكن قديم',
      secret: 'EAAG_THIRD_TOKEN_SECRET_VALUE_8888',
      prisma,
    });
    const revoked = await agencyVaultService.revokeVaultEntry(companyId, entry3.id, {
      actorUserId: 'owner_1',
      actorName: 'المدير',
      reason: 'تم تدوير كلمة المرور',
      prisma,
    });
    expect(revoked.status).toBe('REVOKED');
    expect(prisma.$queryRawUnsafe.mock.calls.some(([sql]) => sql.includes("'REVOKED'") && sql.includes('"secretEncrypted" = \'\''))).toBe(true);
    expect(
      await agencyVaultService.resolveSecretForInternalUse(companyId, {
        credentialId: entry3.id,
        prisma,
      }),
    ).toBeNull();
    expect(prisma._activityLogs.some((l) => l.action === 'VAULT_CREDENTIAL_REVOKED')).toBe(true);
  });

  const save = (prisma, over = {}) =>
    agencyVaultService.createVaultEntry('comp_x', { label: 'توكن', secret: 'EAAG_SOME_TOKEN_SECRET_VALUE_1234', prisma, ...over });

  test('keeps a token active when Meta refuses the request and not the token', async () => {
    const prisma = createInMemoryVaultPrisma();
    const entry = await save(prisma);
    const result = await agencyVaultService.markVaultCredentialFailure('comp_x', entry.id, {
      errorMessage: 'Budget is too low', isAuthExpired: false, prisma,
    });
    expect(result).toBeNull();
    expect(prisma._credentials[0].status).toBe('ACTIVE');
  });

  test.each(['API_KEY', 'OTHER', 'SOMETHING'])('refuses to keep a %s nothing can use or show', async (credentialType) => {
    const prisma = createInMemoryVaultPrisma();
    await expect(save(prisma, { credentialType })).rejects.toMatchObject({ statusCode: 400, code: 'CREDENTIAL_TYPE_NOT_SUPPORTED' });
    await expect(
      agencyVaultService.createVaultRequest('comp_x', { label: 'x', credentialType, prisma }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(prisma._credentials).toHaveLength(0);
  });

  test.each(['PASSWORD', 'ACCOUNT_LOGIN'])('keeps a %s as typed, encrypted, and shows no part of it', async (credentialType) => {
    const prisma = createInMemoryVaultPrisma();
    const password = ' averyveryverylongpassword2027 ';
    const entry = await save(prisma, { credentialType, secret: password, username: 'client@example.test' });
    expect(entry).toMatchObject({ credentialType: 'PASSWORD', secretMasked: '••••', username: 'client@example.test' });
    const [row] = prisma._credentials;
    expect(row.secretEncrypted).toMatch(/^enc:v1:/);
    expect(row.secretLast4).toBeNull();
    expect(require('../../utils/fieldEncryption').decryptField(row.secretEncrypted)).toBe(password);
    expect(JSON.stringify([entry, prisma._activityLogs])).not.toContain('averyvery');
    // A password is never picked up as an ads token.
    expect(await agencyVaultService.resolveSecretForInternalUse('comp_x', { prisma })).toBeNull();
  });

  test('saves nothing when the value cannot be encrypted', async () => {
    const prisma = createInMemoryVaultPrisma();
    const spy = jest.spyOn(require('crypto'), 'createCipheriv').mockImplementation(() => { throw new Error('no cipher'); });
    try {
      await expect(save(prisma)).rejects.toMatchObject({ code: 'VAULT_ENCRYPTION_FAILED' });
    } finally {
      spy.mockRestore();
    }
    expect(prisma._credentials).toHaveLength(0);
  });

  test('never hands out the encrypted text when it cannot be opened', async () => {
    const prisma = createInMemoryVaultPrisma();
    await save(prisma);
    prisma._credentials[0].secretEncrypted = 'enc:v1:broken';
    expect(await agencyVaultService.resolveSecretForInternalUse('comp_x', { prisma })).toBeNull();
  });

  test('writes one activity line an hour for the same use', async () => {
    const prisma = createInMemoryVaultPrisma();
    await save(prisma);
    for (const purpose of ['ads', 'ads', 'ads', 'sync']) {
      await agencyVaultService.resolveSecretForInternalUse('comp_x', { purpose, prisma });
    }
    expect(prisma._credentials[0].usageCount).toBe(4);
    expect(prisma._activityLogs.filter((l) => l.action === 'VAULT_CREDENTIAL_USED')).toHaveLength(2);
  });

  test('looks for ad accounts with the agency tokens only, never with a client token', async () => {
    const prisma = createInMemoryVaultPrisma();
    await agencyVaultService.resolveAllActiveVaultMetaTokens('comp_x', { prisma });
    const sql = prisma.$queryRawUnsafe.mock.calls.map(([q]) => q).find((q) => q.includes('LIMIT 25'));
    expect(sql).toContain('"clientId" IS NULL');
  });
});
