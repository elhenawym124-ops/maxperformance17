const {
  resolveChannelCustomer,
  isPlaceholderName,
  isRealPhone,
  externalIdCandidates,
} = require('../../utils/customerIdentity');

// ── Minimal in-memory Prisma stand-in ────────────────────────────────
// Only the operators the resolver actually uses are implemented, plus the
// real unique constraints from prisma/schema/products.prisma so a duplicate
// is a P2002 here exactly like in Postgres.
const UNIQUE_FIELDS = ['whatsappId', 'telegramId', 'facebookId', 'instagramId', 'tiktokId', 'phoneNormalized'];

const clone = (row) => (row ? JSON.parse(JSON.stringify(row)) : null);

function matches(row, where) {
  if (!where) return true;
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return cond.some((sub) => matches(row, sub));
    if (key === 'AND') return cond.every((sub) => matches(row, sub));
    const value = row[key];
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('in' in cond) return cond.in.includes(value);
      if ('not' in cond) return value !== cond.not;
      if ('endsWith' in cond) return typeof value === 'string' && value.endsWith(cond.endsWith);
      return false;
    }
    return value === cond;
  });
}

function uniqueViolation() {
  const err = new Error('Unique constraint failed');
  err.code = 'P2002';
  return err;
}

function createFakePrisma(seed = []) {
  const rows = seed.map(clone);
  const prisma = {
    rows,
    writes: { creates: 0, updates: 0 },
    customer: {
      findFirst: async ({ where } = {}) => clone(rows.find((row) => matches(row, where)) || null),
      create: async ({ data = {} } = {}) => {
        for (const field of UNIQUE_FIELDS) {
          if (data[field] && rows.some((row) => row.companyId === data.companyId && row[field] === data[field])) {
            throw uniqueViolation();
          }
        }
        prisma.writes.creates += 1;
        const row = {
          id: `cust-${rows.length + 1}`,
          firstName: '',
          lastName: '',
          phone: null,
          phoneNormalized: null,
          email: null,
          metadata: null,
          whatsappId: null,
          telegramId: null,
          facebookId: null,
          instagramId: null,
          tiktokId: null,
          ...data,
        };
        rows.push(row);
        return clone(row);
      },
      update: async ({ where, data = {} } = {}) => {
        const row = rows.find((candidate) => candidate.id === where.id);
        if (!row) throw new Error('customer not found');
        for (const field of UNIQUE_FIELDS) {
          if (data[field] && rows.some((candidate) => candidate.id !== row.id
            && candidate.companyId === row.companyId
            && candidate[field] === data[field])) {
            throw uniqueViolation();
          }
        }
        prisma.writes.updates += 1;
        Object.assign(row, data);
        return clone(row);
      },
    },
  };
  return prisma;
}

describe('customer identity helpers', () => {
  test('isRealPhone rejects WhatsApp pseudo identifiers', () => {
    expect(isRealPhone('201012345678')).toBe(true);
    expect(isRealPhone('+20 101 234 5678')).toBe(true);
    expect(isRealPhone('lid:14805138174180')).toBe(false);
    expect(isRealPhone('14805138174180@lid')).toBe(false);
    expect(isRealPhone('bsuid:AB1234567')).toBe(false);
    expect(isRealPhone('')).toBe(false);
  });

  test('isPlaceholderName flags generated names but keeps real ones', () => {
    expect(isPlaceholderName('WA User 201012345678')).toBe(true);
    expect(isPlaceholderName('TG User 777')).toBe(true);
    expect(isPlaceholderName('عميل واتساب')).toBe(true);
    expect(isPlaceholderName('عميل تليجرام 4321')).toBe(true);
    expect(isPlaceholderName('أحمد علي')).toBe(false);
    expect(isPlaceholderName('')).toBe(true);
  });

  test('externalIdCandidates mirrors WhatsApp id shapes', () => {
    expect(externalIdCandidates('whatsapp', '201012345678@s.whatsapp.net'))
      .toEqual(['201012345678@s.whatsapp.net', '201012345678']);
    expect(externalIdCandidates('whatsapp', '201012345678'))
      .toEqual(['201012345678', '201012345678@s.whatsapp.net']);
    expect(externalIdCandidates('telegram', '777')).toEqual(['777']);
  });
});

describe('resolveChannelCustomer', () => {
  test('creates a Telegram customer with the real profile name', async () => {
    const prisma = createFakePrisma();

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'telegram',
      externalId: '777',
      displayName: 'أحمد علي',
      username: 'ahmed',
    });

    expect(result.created).toBe(true);
    expect(result.customer.firstName).toBe('أحمد');
    expect(result.customer.lastName).toBe('علي');
    expect(result.customer.telegramId).toBe('777');
    expect(result.customer.leadSource).toBe('OTHER');
    const meta = JSON.parse(result.customer.metadata);
    expect(meta.lastChannel).toBe('telegram');
    expect(meta.channelProfiles.telegram).toMatchObject({ externalId: '777', username: 'ahmed' });
  });

  test('links Telegram to the same customer when the phone matches WhatsApp', async () => {
    const prisma = createFakePrisma();

    const wa = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'whatsapp',
      externalId: '201012345678@s.whatsapp.net',
      phone: '201012345678',
      displayName: 'منى حسن',
    });
    expect(wa.created).toBe(true);
    expect(wa.customer.phoneNormalized).toBe('+201012345678');

    const tg = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'telegram',
      externalId: '999',
      phone: '01012345678',
    });

    expect(tg.created).toBe(false);
    expect(tg.matchedBy).toBe('phone');
    expect(tg.customer.id).toBe(wa.customer.id);
    expect(tg.customer.telegramId).toBe('999');
    expect(tg.customer.whatsappId).toBe('201012345678@s.whatsapp.net');
    expect(prisma.rows).toHaveLength(1);
  });

  test('matches a Cloud API bare number against a Baileys JID row', async () => {
    const prisma = createFakePrisma([
      {
        id: 'cust-baileys',
        companyId: 'company-1',
        firstName: 'سارة',
        lastName: '',
        whatsappId: '201012345678',
        phone: '201012345678',
        phoneNormalized: '+201012345678',
      },
    ]);

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'whatsapp',
      externalId: '201012345678@s.whatsapp.net',
      phone: '201012345678',
    });

    expect(result.created).toBe(false);
    expect(result.matchedBy).toBe('identity');
    expect(result.customer.id).toBe('cust-baileys');
    expect(prisma.writes.creates).toBe(0);
  });

  test('upgrades a placeholder name and fills the missing identity', async () => {
    const prisma = createFakePrisma([
      {
        id: 'cust-1',
        companyId: 'company-1',
        firstName: 'WA User 201012345678',
        lastName: '',
        whatsappId: '201012345678@s.whatsapp.net',
        phone: null,
        phoneNormalized: null,
        metadata: null,
      },
    ]);

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'whatsapp',
      externalId: '201012345678@s.whatsapp.net',
      phone: '201012345678',
      displayName: 'سارة إبراهيم',
    });

    expect(result.created).toBe(false);
    expect(result.customer.firstName).toBe('سارة');
    expect(result.customer.lastName).toBe('إبراهيم');
    expect(result.customer.phoneNormalized).toBe('+201012345678');
  });

  test('never overwrites a real name or a stored phone', async () => {
    const prisma = createFakePrisma([
      {
        id: 'cust-1',
        companyId: 'company-1',
        firstName: 'الاسم المسجل',
        lastName: 'في السيستم',
        telegramId: '777',
        phone: '+201099999999',
        phoneNormalized: '+201099999999',
        metadata: '{"channelProfiles":{"telegram":{"externalId":"777"}}}',
      },
    ]);

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'telegram',
      externalId: '777',
      phone: '01012345678',
      displayName: 'اسم مختلف',
    });

    expect(result.customer.firstName).toBe('الاسم المسجل');
    expect(result.customer.lastName).toBe('في السيستم');
    expect(result.customer.phoneNormalized).toBe('+201099999999');
  });

  test('skips group and newsletter chats without creating customers', async () => {
    const prisma = createFakePrisma();

    const group = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'whatsapp',
      externalId: '120363012345678901@g.us',
    });
    const newsletter = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'whatsapp',
      externalId: '120363012345678901@newsletter',
    });

    expect(group.skipped).toBe('non_direct_chat');
    expect(newsletter.skipped).toBe('non_direct_chat');
    expect(prisma.rows).toHaveLength(0);
    expect(prisma.writes.creates).toBe(0);
  });

  test('returns the winning row when a concurrent webhook wins the create race', async () => {
    const winner = {
      id: 'cust-winner',
      companyId: 'company-1',
      firstName: 'سبقت',
      lastName: '',
      whatsappId: '201012345678@s.whatsapp.net',
      phone: '201012345678',
      phoneNormalized: '+201012345678',
      metadata: null,
    };
    const prisma = {
      customer: {
        // identity → phone → suffix → re-read after P2002
        findFirst: jest.fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(winner),
        create: jest.fn().mockRejectedValue(uniqueViolation()),
        update: jest.fn(async ({ data }) => ({ ...winner, ...data })),
      },
    };

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'whatsapp',
      externalId: '201012345678@s.whatsapp.net',
      phone: '201012345678',
      displayName: 'اسم',
    });

    expect(result.created).toBe(false);
    expect(result.matchedBy).toBe('race');
    expect(result.customer.id).toBe('cust-winner');
  });

  test('keeps a duplicate phone conflict from breaking the inbound message', async () => {
    const prisma = createFakePrisma([
      {
        id: 'cust-owner',
        companyId: 'company-1',
        firstName: 'صاحب الرقم',
        lastName: '',
        telegramId: '555',
        phone: '201099999999',
        phoneNormalized: '+201099999999',
      },
      {
        id: 'cust-other',
        companyId: 'company-1',
        firstName: 'عميل تاني',
        lastName: '',
        whatsappId: '201012345678@s.whatsapp.net',
        phone: null,
        phoneNormalized: null,
      },
    ]);

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'whatsapp',
      externalId: '201012345678@s.whatsapp.net',
      phone: '201099999999',
    });

    expect(result.customer.id).toBe('cust-other');
    expect(result.customer.phoneNormalized).toBeNull();
  });

  test('merges channel-specific metadata when it creates the row', async () => {
    const prisma = createFakePrisma();

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'messenger',
      externalId: 'psid-1',
      displayName: 'Ahmed Ali',
      leadSource: 'FACEBOOK',
      extraMetadata: {
        facebookProfile: { first_name: 'Ahmed' },
        profileFetched: true,
        profilePicture: null,
      },
    });

    expect(result.created).toBe(true);
    expect(result.customer.facebookId).toBe('psid-1');
    expect(result.customer.leadSource).toBe('FACEBOOK');
    const meta = JSON.parse(result.customer.metadata);
    expect(meta.channelProfiles.messenger.externalId).toBe('psid-1');
    expect(meta.facebookProfile).toEqual({ first_name: 'Ahmed' });
    expect(meta.profileFetched).toBe(true);
    // null extras are dropped instead of persisted as empty keys
    expect(meta).not.toHaveProperty('profilePicture');
  });

  test('allowCreate=false never creates a row', async () => {
    const prisma = createFakePrisma();

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'telegram',
      externalId: '404',
      allowCreate: false,
    });

    expect(result.skipped).toBe('not_found');
    expect(result.customer).toBeNull();
    expect(prisma.rows).toHaveLength(0);
  });

  test('rejects missing input instead of writing a half row', async () => {
    const prisma = createFakePrisma();

    await expect(resolveChannelCustomer(prisma, { channel: 'telegram', externalId: '1' }))
      .resolves.toMatchObject({ skipped: 'invalid_input' });
    await expect(resolveChannelCustomer(prisma, { companyId: 'c1', channel: 'sms', externalId: '1' }))
      .resolves.toMatchObject({ skipped: 'invalid_input' });
    await expect(resolveChannelCustomer(prisma, { companyId: 'c1', channel: 'telegram' }))
      .resolves.toMatchObject({ skipped: 'missing_external_id' });
    expect(prisma.rows).toHaveLength(0);
  });

  test('falls back to the legacy phone-suffix match before creating a duplicate', async () => {
    const prisma = createFakePrisma([
      {
        id: 'cust-legacy',
        companyId: 'company-1',
        firstName: 'عميل قديم',
        lastName: '',
        whatsappId: null,
        phone: '00201012345678',
        phoneNormalized: null,
      },
    ]);

    const result = await resolveChannelCustomer(prisma, {
      companyId: 'company-1',
      channel: 'whatsapp',
      externalId: '201012345678@s.whatsapp.net',
      phone: '201012345678',
    });

    expect(result.created).toBe(false);
    expect(result.matchedBy).toBe('phone_suffix');
    expect(result.customer.id).toBe('cust-legacy');
    expect(result.customer.whatsappId).toBe('201012345678@s.whatsapp.net');
  });
});
