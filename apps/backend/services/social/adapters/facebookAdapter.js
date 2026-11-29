/**
 * Facebook Page adapter — reuses the same Graph endpoints as
 * controller/facebookPublishController.js but publishes ONE target at a time.
 */

const axios = require('axios');
const { getSharedPrismaClient } = require('../../sharedDatabase');
const { getMetaGraphApiVersion } = require('../../../config/metaApi');
const { resolveSystemUserPageToken } = require('../../facebookSystemUserTokenService');
const { toPublicUrl, isVideoUrl, normalizeMediaList } = require('../utils');

const MAX_PHOTOS = 10;

async function resolvePage(companyId, pageId) {
  const db = getSharedPrismaClient();
  const page = await db.facebookPage.findFirst({ where: { companyId, pageId } });
  if (!page) {
    throw new Error('صفحة فيسبوك غير مربوطة بهذه الشركة');
  }
  const token =
    (await resolveSystemUserPageToken(page).catch(() => null)) || page.pageAccessToken || null;
  if (!token) {
    throw new Error('لا يوجد توكن صالح لصفحة فيسبوك، أعد ربط الصفحة');
  }
  return { page, token };
}

async function publish({ companyId, target, post }) {
  const { page, token } = await resolvePage(companyId, target.targetRef);
  const api = getMetaGraphApiVersion();
  const base = `https://graph.facebook.com/${api}/${page.pageId}`;
  const message = post.body || '';
  const link = post.linkUrl || null;
  const media = normalizeMediaList(post.mediaUrls).map(toPublicUrl).filter(Boolean);

  if (media.length === 1 && isVideoUrl(media[0])) {
    const res = await axios.post(`${base}/videos`, {
      access_token: token,
      file_url: media[0],
      description: message,
    });
    return { externalId: res.data.id, permalink: `https://www.facebook.com/${res.data.id}` };
  }

  if (media.length === 1) {
    const res = await axios.post(`${base}/photos`, {
      access_token: token,
      url: media[0],
      caption: message,
    });
    return {
      externalId: res.data.post_id || res.data.id,
      permalink: `https://www.facebook.com/${res.data.post_id || res.data.id}`,
    };
  }

  if (media.length > 1) {
    const mediaIds = [];
    for (const url of media.slice(0, MAX_PHOTOS)) {
      const uploaded = await axios.post(`${base}/photos`, {
        access_token: token,
        url,
        published: false,
      });
      if (uploaded.data?.id) mediaIds.push(uploaded.data.id);
    }
    const res = await axios.post(`${base}/feed`, {
      access_token: token,
      message,
      attached_media: mediaIds.map((id) => ({ media_fbid: id })),
      ...(link ? { link } : {}),
    });
    return { externalId: res.data.id, permalink: `https://www.facebook.com/${res.data.id}` };
  }

  const res = await axios.post(`${base}/feed`, {
    access_token: token,
    message: message || ' ',
    ...(link ? { link } : {}),
  });
  return { externalId: res.data.id, permalink: `https://www.facebook.com/${res.data.id}` };
}

module.exports = { platform: 'FACEBOOK', publish };
