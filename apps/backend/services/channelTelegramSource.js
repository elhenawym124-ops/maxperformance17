// One Telegram channel as the product source for a company (settings + reading).
const { listingError, invalidInput } = require('./marketplaceListingShared');
const { resolvePrisma } = require('./marketplaceListingStorage');
const { isDevCopy } = require('../utils/processOwnership');
const CATEGORY_SOURCE = 'channel_telegram_source';
const CATEGORY_IMPORT = 'channel_telegram_import';
const SOURCE_ITEM_KEY = 'default';
const MAX_TEXT = 4000;
const MAX_RAW_BATCH = 100;
const MAX_DIALOGS = 300;
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const STALE_IMPORT_MS = 10 * 60 * 1000;
const MSG_SOURCE_NOT_SET = 'اختر قناة تيليجرام أولًا من OmniSeller > ربط المنصات';
const MSG_NOT_CONNECTED = 'رقم تيليجرام غير متصل. أعد ربطه من ربط المنصات';
const MSG_UNAVAILABLE = 'تعذر الاتصال بتيليجرام حاليًا. حاول مرة أخرى بعد قليل';
const MSG_DEV_COPY = 'تيليجرام معطل على نسخة التطوير (disabled on the development copy)';
const MSG_CHANNEL_NOT_FOUND = 'القناة غير موجودة أو الحساب مش عضو فيها';
function sourceError(code, statusCode, message) {
  const err = listingError(code, statusCode, message);
  err.isSourceSafe = true;
  return err;
}
const sourceNotSet = () => sourceError('TELEGRAM_SOURCE_NOT_SET', 409, MSG_SOURCE_NOT_SET);
const telegramNotConnected = () => sourceError('TELEGRAM_NOT_CONNECTED', 409, MSG_NOT_CONNECTED);
const telegramUnavailable = (message) => sourceError('TELEGRAM_UNAVAILABLE', 503, message || MSG_UNAVAILABLE);
const channelNotFound = () => sourceError('TELEGRAM_CHANNEL_NOT_FOUND', 404, MSG_CHANNEL_NOT_FOUND);
function ensureTelegramAvailable() {
  if (isDevCopy()) throw telegramUnavailable(MSG_DEV_COPY);
}
function mapTelegramError(error) {
  if (error && error.isSourceSafe) return error;
  const raw = `${error?.code || ''} ${error?.error || ''} ${error?.message || ''}`;
  if (error?.requiresReauth || /AUTH_KEY_UNREGISTERED|AUTH_KEY_INVALID|SESSION_REVOKED|SESSION_EXPIRED|USER_DEACTIVATED|Not logged in|No session found|Session expired|\b401\b/i.test(raw)) {
    return telegramNotConnected();
  }
  if (/development copy|MAXP_DEV_COPY/i.test(raw)) return telegramUnavailable(MSG_DEV_COPY);
  const flood = raw.match(/FLOOD_WAIT(?:_|-)?(\d+)/i)
    || raw.match(/A wait of (\d+) seconds/i)
    || (Number.isFinite(Number(error?.seconds)) && Number(error.seconds) > 0 ? [null, String(error.seconds)] : null);
  if (flood) {
    const minutes = Math.max(1, Math.ceil((Number(flood[1]) || 0) / 60));
    return telegramUnavailable(`تيليجرام يطلب الانتظار ${minutes} دقيقة قبل المحاولة مرة أخرى`);
  }
  if (/CHANNEL_INVALID|CHANNEL_PRIVATE|CHAT_ID_INVALID|PEER_ID_INVALID|CHANNEL_NOT_FOUND|Unable to resolve Telegram chat/i.test(raw)) return channelNotFound();
  return telegramUnavailable();
}
const userbot = () => require('./TelegramUserbotService');
function parsePayload(row) {
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.payloadJson || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}
const importKey = (channelId, postId) => `${String(channelId)}:${String(postId)}`;
function publicSource(setting) {
  if (!setting) return null;
  return { accountId: setting.accountId, title: setting.title || '', username: setting.username || null, updatedAt: setting.updatedAt || null };
}
const isAccountConnected = (c) => Boolean(c && c.isActive && (c.sessionString || c.clientSession));
function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits ? `•••${digits.slice(-4)}` : '';
}
function normalizeUsername(value) {
  const text = String(value || '').trim().replace(/^@+/, '');
  return text || null;
}
async function getSourceSetting(companyId, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const row = await prisma.marketplaceHubConfig.findFirst({
    where: { companyId: String(companyId), category: CATEGORY_SOURCE, itemKey: SOURCE_ITEM_KEY },
  });
  return parsePayload(row);
}
async function saveSourceSetting(companyId, payload, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const payloadJson = JSON.stringify(payload);
  const where = { companyId: String(companyId), category: CATEGORY_SOURCE, itemKey: SOURCE_ITEM_KEY };
  const existing = await prisma.marketplaceHubConfig.findFirst({ where });
  if (existing) {
    await prisma.marketplaceHubConfig.updateMany({ where: { id: existing.id, ...where }, data: { payloadJson } });
    return payload;
  }
  try {
    await prisma.marketplaceHubConfig.create({ data: { ...where, payloadJson } });
  } catch (err) {
    if (err?.code !== 'P2002') throw err;
    await prisma.marketplaceHubConfig.updateMany({ where, data: { payloadJson } });
  }
  return payload;
}
async function deleteSourceSetting(companyId, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  await prisma.marketplaceHubConfig.deleteMany({
    where: { companyId: String(companyId), category: CATEGORY_SOURCE, itemKey: SOURCE_ITEM_KEY },
  });
}
async function listAccountRows(companyId, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  return prisma.telegramConfig.findMany({
    where: { companyId: String(companyId), type: 'USERBOT' },
    select: { id: true, label: true, clientPhone: true, isActive: true, sessionString: true, clientSession: true },
  });
}
async function getAccountRow(companyId, accountId, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  if (!accountId) throw invalidInput('رقم تيليجرام مطلوب');
  return prisma.telegramConfig.findFirst({
    where: { id: String(accountId), companyId: String(companyId), type: 'USERBOT' },
  });
}
async function getSelectedAccount(companyId, accountId, prismaArg) {
  const account = await getAccountRow(companyId, accountId, prismaArg);
  if (!account) throw invalidInput('حساب تيليجرام غير موجود');
  if (!isAccountConnected(account)) throw telegramNotConnected();
  return account;
}
async function loadSavedContext(companyId, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const setting = await getSourceSetting(companyId, prisma);
  if (!setting || !setting.accountId || !setting.chatId) throw sourceNotSet();
  const account = await getAccountRow(companyId, setting.accountId, prisma);
  if (!account || !isAccountConnected(account)) throw telegramNotConnected();
  return { setting, account };
}
function buildChatReference(setting) {
  const id = String(setting.channelId || setting.chatId);
  if (setting.peerType === 'chat') {
    return { inputPeer: { className: 'InputPeerChat', peerType: 'chat', chatId: id, id } };
  }
  const inputPeer = { className: 'InputPeerChannel', peerType: 'channel', channelId: id, id };
  if (setting.accessHash) inputPeer.accessHash = String(setting.accessHash);
  return { inputPeer };
}
async function callDialogs(accountId, companyId) {
  ensureTelegramAvailable();
  let res;
  try { res = await userbot().getDialogs(accountId, companyId, MAX_DIALOGS); } catch (err) { throw mapTelegramError(err); }
  if (!res || res.success !== true) throw mapTelegramError(res || {});
  return Array.isArray(res.data) ? res.data : [];
}
async function callGetChannelPosts(configId, companyId, chatId, options, chatReference) {
  ensureTelegramAvailable();
  let res;
  try {
    res = await userbot().getChannelPosts(configId, companyId, chatId, options || {}, chatReference || {});
  } catch (err) { throw mapTelegramError(err); }
  if (!res || res.success !== true) throw mapTelegramError(res || {});
  return Array.isArray(res.data) ? res.data : [];
}
function messageInfo(msg) {
  const id = Number(msg?.id);
  const media = msg?.media || null;
  // Read the media itself: gramjs `msg.photo` also returns the preview picture of a link in the text.
  const photo = media?.photo;
  const doc = media?.document || null;
  const mime = String(doc?.mimeType || doc?.mime || '').toLowerCase();
  const isPhoto = Boolean(photo || (doc && mime.startsWith('image/') && Number(doc.size || 0) <= MAX_PHOTO_BYTES));
  const isWebPage = Boolean(media && (media.className === 'MessageMediaWebPage' || media.webpage));
  const hasMedia = Boolean(media);
  const rawText = typeof msg?.message === 'string' ? msg.message : (typeof msg?.text === 'string' ? msg.text : '');
  const isService = Boolean(msg?.action || msg?.className === 'MessageService' || msg?._ === 'messageService');
  const rawDate = msg?.date;
  // Telegram dates are in seconds.
  const ms = typeof rawDate === 'number' ? rawDate * 1000 : new Date(rawDate).getTime();
  const groupedId = msg?.groupedId !== undefined && msg?.groupedId !== null ? String(msg.groupedId) : null;
  return { id, text: rawText, isService, groupedId, isPhoto, hasOtherMedia: hasMedia && !isPhoto && !isWebPage, dateMs: Number.isFinite(ms) ? ms : 0 };
}
function groupRawMessages(rawMessages) {
  const infos = (Array.isArray(rawMessages) ? rawMessages : [])
    .map(messageInfo)
    .filter((m) => Number.isFinite(m.id) && !m.isService)
    .sort((a, b) => b.id - a.id);
  const groups = new Map();
  for (const info of infos) {
    const key = info.groupedId ? `g:${info.groupedId}` : `m:${info.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(info);
  }
  const posts = [];
  for (const list of groups.values()) {
    const asc = [...list].sort((a, b) => a.id - b.id);
    const photoIds = asc.filter((m) => m.isPhoto).map((m) => m.id);
    const caption = asc.find((m) => m.text && m.text.trim());
    const dateMs = asc.reduce((latest, m) => (m.dateMs > latest ? m.dateMs : latest), asc[0].dateMs);
    posts.push({
      postId: asc[0].id,
      text: caption ? caption.text.trim().slice(0, MAX_TEXT) : '',
      date: new Date(dateMs).toISOString(),
      photoIds,
      photoCount: photoIds.length,
      hasOtherMedia: asc.some((m) => m.hasOtherMedia),
    });
  }
  return posts.sort((a, b) => b.postId - a.postId);
}
function parseLimit(value) {
  if (value === undefined || value === null || value === '') return 20;
  if (!/^\d+$/.test(String(value)) || Number(value) < 1 || Number(value) > 50) throw invalidInput('حد الصفحة يجب أن يكون من 1 إلى 50');
  return Number(value);
}
function parseBefore(value) {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(num) || num <= 0) throw invalidInput('قيمة before غير صالحة');
  return num;
}
function parseDialog(dialog) {
  const inputPeer = dialog?.inputPeer && typeof dialog.inputPeer === 'object' ? dialog.inputPeer : {};
  const peer = inputPeer.peerType || '';
  const isUser = Boolean(dialog?.isUser || peer === 'user' || inputPeer.className === 'InputPeerUser');
  const isChannel = Boolean(dialog?.isChannel || peer === 'channel' || inputPeer.className === 'InputPeerChannel' || inputPeer.channelId);
  const isGroup = Boolean(dialog?.isGroup || peer === 'chat' || inputPeer.className === 'InputPeerChat' || inputPeer.chatId);
  const id = String(dialog?.id || dialog?.legacyId || inputPeer.id || inputPeer.channelId || inputPeer.chatId || '');
  const title = String(dialog?.name || dialog?.title || dialog?.entity?.title || '').trim() || 'قناة تيليجرام';
  const username = normalizeUsername(dialog?.username || inputPeer?.username || dialog?.entity?.username);
  const kind = (dialog?.isGroup || inputPeer.className === 'InputPeerChat' || peer === 'chat') ? 'group' : 'channel';
  const channelPeer = !(peer === 'chat' || inputPeer.className === 'InputPeerChat' || inputPeer.chatId);
  return { id, title, username, isUser, isChannel, isGroup, kind, inputPeer, channelPeer };
}
async function getSourceOverview(companyId, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const [setting, rows] = await Promise.all([getSourceSetting(companyId, prisma), listAccountRows(companyId, prisma)]);
  const accounts = (rows || []).map((row) => ({
    id: String(row.id), label: row.label || '', phone: maskPhone(row.clientPhone), connected: isAccountConnected(row),
  }));
  return { source: publicSource(setting), accounts };
}
async function listSourceChannels(companyId, accountId, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const account = await getSelectedAccount(companyId, accountId, prisma);
  const dialogs = await callDialogs(account.id, companyId);
  const out = [];
  const seen = new Set();
  for (const dialog of dialogs) {
    const info = parseDialog(dialog);
    if (info.isUser || (!info.isChannel && !info.isGroup) || !info.id || seen.has(info.id)) continue;
    seen.add(info.id);
    out.push({ id: info.id, title: info.title, username: info.username, kind: info.kind });
  }
  return { channels: out };
}
async function saveSource(companyId, { accountId, chatId } = {}, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  if (!accountId || !chatId) throw invalidInput('رقم تيليجرام والقناة مطلوبان');
  const account = await getSelectedAccount(companyId, accountId, prisma);
  const dialogs = await callDialogs(account.id, companyId);
  const target = String(chatId);
  const dialog = dialogs.find((d) => {
    const info = parseDialog(d);
    return info.id === target || String(d?.id) === target || String(d?.legacyId) === target
      || String(info.inputPeer?.channelId || '') === target || String(info.inputPeer?.chatId || '') === target;
  });
  if (!dialog) throw channelNotFound();
  const info = parseDialog(dialog);
  if (info.isUser || (!info.isChannel && !info.isGroup)) throw invalidInput('لا يمكن اختيار محادثة خاصة. اختر قناة أو جروب فقط');
  const channelId = String(info.channelPeer
    ? (info.inputPeer.channelId || info.inputPeer.id || dialog.legacyId || dialog.id)
    : (info.inputPeer.chatId || info.inputPeer.id || dialog.legacyId || dialog.id));
  const accessHash = info.channelPeer ? (info.inputPeer.accessHash ?? dialog.accessHash ?? null) : null;
  const payload = {
    accountId: String(account.id),
    chatId: String(dialog.id || channelId),
    channelId,
    peerType: info.channelPeer ? 'channel' : 'chat',
    accessHash: accessHash !== null && accessHash !== undefined ? String(accessHash) : null,
    title: info.title,
    username: info.username,
    updatedAt: new Date().toISOString(),
  };
  await saveSourceSetting(companyId, payload, prisma);
  return publicSource(payload);
}
async function removeSource(companyId, prismaArg) {
  await deleteSourceSetting(companyId, prismaArg);
  return { removed: true };
}
async function getSourcePosts(companyId, { limit, before } = {}, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  const pageLimit = parseLimit(limit);
  const beforeId = parseBefore(before);
  const { setting, account } = await loadSavedContext(companyId, prisma);
  const rawBatch = Math.min(MAX_RAW_BATCH, pageLimit * 10 + 10);
  const byId = new Map();
  let cursor = beforeId ? String(beforeId) : null;
  let exhausted = false;
  let posts = [];
  let detectedUsername = null;
  for (let round = 0; round < 30; round += 1) {
    const options = { limit: rawBatch };
    if (cursor) options.before = cursor;
    const batch = await callGetChannelPosts(account.id, companyId, setting.chatId, options, buildChatReference(setting));
    if (!detectedUsername) {
      const rawWithChat = batch.find((m) => m?.chat?.username || m?._chat?.username);
      detectedUsername = rawWithChat ? normalizeUsername(rawWithChat.chat?.username || rawWithChat._chat?.username) : null;
    }
    const clean = batch.filter((m) => m && Number.isFinite(Number(m.id)));
    if (!clean.length) { exhausted = true; break; }
    for (const msg of clean) { const id = String(msg.id); if (!byId.has(id)) byId.set(id, msg); }
    const minId = Math.min(...clean.map((m) => Number(m.id)));
    if (cursor && minId >= Number(cursor)) { exhausted = true; break; }
    if (clean.length < rawBatch) exhausted = true;
    cursor = String(minId);
    posts = groupRawMessages([...byId.values()]);
    if (posts.length > pageLimit || exhausted) break;
  }
  const pagePosts = posts.slice(0, pageLimit);
  const hasMore = posts.length > pageLimit || !exhausted;
  const nextBefore = hasMore && pagePosts.length ? pagePosts[pagePosts.length - 1].postId : null;
  const channelKey = String(setting.channelId || setting.chatId);
  const keys = pagePosts.map((p) => importKey(channelKey, p.postId));
  const rows = keys.length
    ? await prisma.marketplaceHubConfig.findMany({
      where: { companyId: String(companyId), category: CATEGORY_IMPORT, itemKey: { in: keys } },
    }) : [];
  const recordByKey = new Map();
  for (const row of rows || []) recordByKey.set(row.itemKey, parsePayload(row));
  const doneIds = [];
  for (const rec of recordByKey.values()) {
    if (rec?.status === 'DONE' && rec.productId) doneIds.push(String(rec.productId));
  }
  const aliveIds = new Set();
  if (doneIds.length) {
    const alive = await prisma.product.findMany({
      where: { companyId: String(companyId), id: { in: doneIds }, deletedAt: null }, select: { id: true },
    });
    for (const product of alive || []) aliveIds.add(String(product.id));
  }
  const username = setting.username || detectedUsername || null;
  const resultPosts = pagePosts.map((post) => {
    const rec = recordByKey.get(importKey(channelKey, post.postId)) || null;
    let imported = false;
    let productId = null;
    if (rec?.status === 'IMPORTING') imported = Date.now() - Date.parse(rec.at) < STALE_IMPORT_MS;
    else if (rec?.status === 'DONE' && rec.productId && aliveIds.has(String(rec.productId))) {
      imported = true;
      productId = String(rec.productId);
    }
    return {
      postId: post.postId, text: post.text, date: post.date, photoCount: post.photoCount,
      hasOtherMedia: post.hasOtherMedia,
      link: username ? `https://t.me/${username}/${post.postId}` : null,
      imported, productId,
    };
  });
  return {
    channel: { title: setting.title || '', username },
    posts: resultPosts,
    nextBefore,
  };
}
async function getImportRow(companyId, itemKey, prismaArg) {
  const prisma = resolvePrisma(prismaArg);
  return prisma.marketplaceHubConfig.findFirst({
    where: { companyId: String(companyId), category: CATEGORY_IMPORT, itemKey: String(itemKey) },
  });
}
module.exports = {
  CATEGORY_SOURCE, CATEGORY_IMPORT, SOURCE_ITEM_KEY, MAX_PHOTO_BYTES, STALE_IMPORT_MS,
  sourceError, sourceNotSet, telegramNotConnected, telegramUnavailable, channelNotFound,
  ensureTelegramAvailable, mapTelegramError, parsePayload, importKey, publicSource,
  isAccountConnected, maskPhone, normalizeUsername, getSourceSetting, saveSourceSetting,
  deleteSourceSetting, listAccountRows, getAccountRow, getSelectedAccount, loadSavedContext,
  buildChatReference, callGetChannelPosts, groupRawMessages, parseLimit, parseBefore,
  getSourceOverview, listSourceChannels, saveSource, removeSource, getSourcePosts,
  getImportRow,
};
