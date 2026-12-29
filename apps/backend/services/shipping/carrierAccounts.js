/**
 * Several accounts of one company with the same carrier.
 *
 * An account is a ShippingCompany row. The feature is off until a second account is added: from
 * then on each account row carries `settings.accountRole` ('primary' for the one the company
 * started with, 'extra' for the others) and one of them `settings.isDefaultAccount`.
 *
 * The carrier's fields on Company always mirror the default account. With a single account every
 * function falls back to exactly what ran before.
 */

const toClientCode = (value) => {
  const digits = parseInt(String(value ?? '').replace(/\D/g, ''), 10);
  return Number.isFinite(digits) && digits > 0 ? digits : null;
};
const toText = (value) => String(value ?? '').trim() || null;

/**
 * Carriers that support it. `identity` is what the first account really ships with today, `input`
 * reads the add form, `mirror` is what Company holds once an account becomes the default.
 */
const ACCOUNT_PROVIDERS = Object.freeze({
  TURBO: {
    label: 'تربو',
    companyFields: { turboApiKey: true, turboMainClientCode: true, turboSenderNumber: true },
    companyKey: (company) => company?.turboApiKey,
    details: (settings) => ({
      mainClientCode: toClientCode(settings.mainClientCode || settings.clientCode || settings.customerId),
      senderNumber: settings.senderNumber || settings.phone || settings.senderPhone || null,
    }),
    // Older stores kept the client code only on the company: copy it down before the mirror moves.
    identity: (row, settings, company) => ({
      apiKey: company.turboApiKey || row.apiKey || settings.apiKey,
      mainClientCode: company.turboMainClientCode || settings.mainClientCode || null,
      senderNumber: company.turboSenderNumber || settings.senderNumber || null,
    }),
    input: ({ mainClientCode, senderNumber }) => {
      const code = toClientCode(mainClientCode);
      if (!code) throw fail(400, 'كود العميل مطلوب');
      return { mainClientCode: code, senderNumber: toText(senderNumber) };
    },
    // One key may serve several client codes.
    isSame: (account, added) => account.mainClientCode === added.mainClientCode,
    mirror: (account, shared) => ({
      turboApiKey: account.apiKey,
      turboMainClientCode: account.mainClientCode,
      turboSenderNumber: toText(account.senderNumber),
      turboEnabled: true,
      ...(shared.autoCreateShipments !== undefined ? { turboAutoCreate: Boolean(shared.autoCreateShipments) } : {}),
    }),
  },
  BOSTA: {
    label: 'بوستا',
    companyFields: { bostaApiKey: true },
    companyKey: (company) => company?.bostaApiKey,
    details: () => ({}),
    identity: (row, settings, company) => ({ apiKey: row.apiKey || settings.apiKey || company.bostaApiKey }),
    input: ({ pickupAddress }) => (toText(pickupAddress) ? { pickupAddress: toText(pickupAddress) } : {}),
    isSame: () => true,
    mirror: (account) => ({ bostaApiKey: account.apiKey, bostaEnabled: true }),
  },
});

/** How orders are shipped, not who ships them: always the same on every account of a carrier. */
const SHARED_SETTING_KEYS = Object.freeze([
  'autoCreateShipments',
  'shipmentCreateTrigger',
  'aiAreaResolverEnabled',
  'aiAreaResolverOnCreate',
]);

const parseJson = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

// `turboAccount` is the name the mark had on 29 December 2026, when only Turbo had accounts.
const accountRole = (row) => {
  if (!ACCOUNT_PROVIDERS[row?.providerKey]) return null;
  const settings = parseJson(row.settings);
  return settings.accountRole || settings.turboAccount || null;
};
const isAccountRow = (row) => Boolean(accountRole(row));

/** What a screen needs to know about an account row. */
const describeAccount = (row) =>
  isAccountRow(row)
    ? { accountRole: accountRole(row), isDefaultAccount: parseJson(row.settings).isDefaultAccount === true }
    : {};

const toAccount = (row) => {
  const settings = parseJson(row.settings);
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive !== false,
    isPrimary: accountRole(row) === 'primary',
    isDefault: settings.isDefaultAccount === true,
    apiKey: row.apiKey || settings.apiKey || null,
    ...ACCOUNT_PROVIDERS[row.providerKey].details(settings),
    row,
  };
};

const SINGLE = Object.freeze({ multi: false, accounts: [], defaultAccount: null, primaryAccount: null });

async function loadCarrierAccounts(prisma, companyId, providerKey) {
  if (!companyId || !ACCOUNT_PROVIDERS[providerKey]) return SINGLE;
  if (typeof prisma?.shippingCompany?.findMany !== 'function') return SINGLE;
  const rows = await prisma.shippingCompany.findMany({
    where: { companyId, providerKey },
    orderBy: { createdAt: 'asc' },
  });
  const accounts = (Array.isArray(rows) ? rows : [])
    .filter((row) => row.providerKey === providerKey && isAccountRow(row))
    .map(toAccount);
  if (!accounts.some((account) => !account.isPrimary)) return SINGLE;
  const primaryAccount = accounts.find((account) => account.isPrimary) || accounts[0];
  return {
    multi: true,
    accounts,
    primaryAccount,
    defaultAccount: accounts.find((account) => account.isDefault) || primaryAccount,
  };
}

/** The row that ships new orders. `legacyQuery` runs when there is one account. */
async function findDefaultCarrier(prisma, companyId, providerKey, legacyQuery) {
  const { multi, defaultAccount } = await loadCarrierAccounts(prisma, companyId, providerKey);
  if (!multi) return prisma.shippingCompany.findFirst(legacyQuery);
  return defaultAccount.isActive ? defaultAccount.row : null;
}

/**
 * Account for a new shipment: the chosen one, else the default. Null means the company's own
 * configuration decides, as with a single account (also when the carrier itself is switched off).
 */
async function resolveNewShipmentAccount(prisma, companyId, providerKey, accountId = null) {
  const { multi, accounts, defaultAccount } = await loadCarrierAccounts(prisma, companyId, providerKey);
  if (!multi) return null;
  const account = accountId ? accounts.find((item) => item.id === accountId) : defaultAccount;
  if (account?.isActive && account.apiKey) return account;
  if (!accountId) return null;
  throw fail(400, `حساب ${ACCOUNT_PROVIDERS[providerKey].label} المختار متوقف أو غير موجود`);
}

// ── Managing the accounts ────────────────────────────────────────────────

function fail(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const pickShared = (settings) =>
  Object.fromEntries(SHARED_SETTING_KEYS.filter((key) => settings[key] !== undefined).map((key) => [key, settings[key]]));

const identityOf = (provider, row, company) => {
  const settings = parseJson(row.settings);
  const identity = provider.identity(row, settings, company || {});
  return { apiKey: identity.apiKey, settings: { ...settings, ...identity } };
};

const lockAccounts = async (tx, companyId, providerKey) => {
  if (typeof tx.$executeRaw === 'function') {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`carrier-accounts:${providerKey}:${companyId}`}))`;
  }
};

const hasKey = (row) => Boolean(row.apiKey || parseJson(row.settings).apiKey);

/** Is the carrier already connected, so that another key means another account? */
async function isCarrierConnected(prisma, companyId, providerKey) {
  const provider = ACCOUNT_PROVIDERS[providerKey];
  if (!provider) return false;
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: provider.companyFields });
  if (provider.companyKey(company)) return true;
  const rows = await prisma.shippingCompany.findMany({ where: { companyId, providerKey, isActive: true } });
  return (Array.isArray(rows) ? rows : []).some(hasKey);
}

async function addCarrierAccount(prisma, companyId, providerKey, { name, apiKey, ...input }) {
  const provider = ACCOUNT_PROVIDERS[providerKey];
  const key = toText(apiKey);
  const accountName = toText(name);
  if (!accountName) throw fail(400, 'اسم الحساب مطلوب');
  if (!key) throw fail(400, 'مفتاح الـ API مطلوب');
  const details = provider.input(input);

  return prisma.$transaction(async (tx) => {
    await lockAccounts(tx, companyId, providerKey);
    const company = await tx.company.findUnique({ where: { id: companyId }, select: provider.companyFields });
    const rows = await tx.shippingCompany.findMany({
      where: { companyId, providerKey },
      orderBy: { createdAt: 'asc' },
    });

    let members = rows.filter(isAccountRow);
    if (!members.some((row) => accountRole(row) === 'extra')) {
      const companyKey = provider.companyKey(company);
      const hasCompanyKey = (row) => Boolean(companyKey) && row.apiKey === companyKey;
      const primary =
        members[0] ||
        rows.find((row) => row.isActive && hasCompanyKey(row)) ||
        rows.find(hasCompanyKey) ||
        rows.find((row) => row.isActive && (companyKey || hasKey(row)));
      const identity = primary ? identityOf(provider, primary, company) : null;
      if (!identity?.apiKey) throw fail(400, `اربط حساب ${provider.label} الأول قبل إضافة حساب تاني`);
      members = [
        await tx.shippingCompany.update({
          where: { id: primary.id },
          data: {
            apiKey: identity.apiKey,
            settings: JSON.stringify({ ...identity.settings, accountRole: 'primary', isDefaultAccount: true }),
          },
        }),
      ];
    }

    const accounts = members.map(toAccount);
    if (accounts.some((account) => account.apiKey === key && provider.isSame(account, details))) {
      throw fail(409, 'الحساب ده مضاف قبل كده');
    }
    const current = accounts.find((account) => account.isDefault) || accounts[0];

    return tx.shippingCompany.create({
      data: {
        companyId,
        name: accountName,
        slug: `${providerKey.toLowerCase()}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        phone: current.row.phone,
        website: current.row.website,
        providerKey,
        integrationMode: 'LIVE',
        apiKey: key,
        isActive: true,
        settings: JSON.stringify({
          ...pickShared(parseJson(current.row.settings)),
          providerKey,
          integrationMode: 'LIVE',
          apiKey: key,
          ...details,
          accountRole: 'extra',
          isDefaultAccount: false,
        }),
      },
    });
  });
}

async function setDefaultCarrierAccount(prisma, companyId, accountId) {
  const chosen = await prisma.shippingCompany.findFirst({ where: { id: accountId, companyId } });
  const providerKey = chosen?.providerKey;
  const provider = ACCOUNT_PROVIDERS[providerKey];
  if (!provider) throw fail(404, 'الحساب غير موجود');

  return prisma.$transaction(async (tx) => {
    await lockAccounts(tx, companyId, providerKey);
    const state = await loadCarrierAccounts(tx, companyId, providerKey);
    const target = state.accounts.find((account) => account.id === accountId);
    if (!target) throw fail(404, 'الحساب غير موجود');
    if (!target.isActive) throw fail(400, 'فعّل الحساب الأول قبل ما تخليه الافتراضي');
    if (target.isDefault) return target.row;

    const company = await tx.company.findUnique({ where: { id: companyId }, select: provider.companyFields });
    const previous = state.defaultAccount;
    const identity = identityOf(provider, previous.row, company);
    await tx.shippingCompany.update({
      where: { id: previous.id },
      data: { apiKey: identity.apiKey, settings: JSON.stringify({ ...identity.settings, isDefaultAccount: false }) },
    });
    const shared = pickShared(parseJson(previous.row.settings));
    const row = await tx.shippingCompany.update({
      where: { id: target.id },
      data: { settings: JSON.stringify({ ...parseJson(target.row.settings), ...shared, isDefaultAccount: true }) },
    });
    await tx.company.update({ where: { id: companyId }, data: provider.mirror(target, shared) });
    return row;
  });
}

/** The edit form replaces the settings, so what makes the row an account is put back on it. */
function keepAccountMark(incomingSettings, stored) {
  if (!isAccountRow(stored)) return incomingSettings;
  const { turboAccount, ...settings } = parseJson(incomingSettings);
  return JSON.stringify({ ...settings, ...describeAccount(stored) });
}

/** Keep the shipping rules identical on the other accounts after one of them was saved. */
async function shareAccountSettings(prisma, companyId, savedRow) {
  const { multi, accounts } = await loadCarrierAccounts(prisma, companyId, savedRow.providerKey);
  if (!multi) return;
  const shared = pickShared(parseJson(savedRow.settings));
  for (const account of accounts) {
    if (account.id === savedRow.id) continue;
    const settings = parseJson(account.row.settings);
    if (Object.keys(shared).every((key) => settings[key] === shared[key])) continue;
    await prisma.shippingCompany.update({
      where: { id: account.id },
      data: { settings: JSON.stringify({ ...settings, ...shared }) },
    });
  }
}

module.exports = {
  ACCOUNT_PROVIDERS,
  addCarrierAccount,
  describeAccount,
  findDefaultCarrier,
  isAccountRow,
  isCarrierConnected,
  keepAccountMark,
  loadCarrierAccounts,
  parseJson,
  resolveNewShipmentAccount,
  setDefaultCarrierAccount,
  shareAccountSettings,
};
