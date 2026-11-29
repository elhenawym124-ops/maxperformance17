/**
 * Instagram adapter — reuses services/instagramGraphService.js (container → publish).
 */

const instagramGraphService = require('../../instagramGraphService');
const { toPublicUrl, isVideoUrl, normalizeMediaList } = require('../utils');

const MAX_CAROUSEL = 10;

async function publish({ companyId, target, post }) {
  const igTarget = await instagramGraphService.resolveInstagramTarget(companyId, {
    igAccountId: target.targetRef,
  });

  const caption = post.body || '';
  const media = normalizeMediaList(post.mediaUrls).map(toPublicUrl).filter(Boolean);

  if (!media.length) {
    throw new Error('انستجرام لا يقبل منشورًا بدون صورة أو فيديو');
  }

  let options;
  if (media.length > 1) {
    options = {
      mediaType: 'CAROUSEL',
      caption,
      carouselItems: media.slice(0, MAX_CAROUSEL).map((url) =>
        isVideoUrl(url) ? { videoUrl: url } : { imageUrl: url }
      ),
    };
  } else if (isVideoUrl(media[0])) {
    options = { mediaType: 'REELS', caption, videoUrl: media[0], isReel: true };
  } else {
    options = { mediaType: 'IMAGE', caption, imageUrl: media[0] };
  }

  const { containerId } = await instagramGraphService.createPublishContainer(igTarget, options);
  await instagramGraphService.waitForContainer(igTarget, containerId);

  const published = await instagramGraphService.publishContainer(igTarget, containerId);
  const externalId = published?.mediaId || containerId;

  return {
    externalId,
    permalink: igTarget.igUsername ? `https://www.instagram.com/${igTarget.igUsername}` : null,
  };
}

module.exports = { platform: 'INSTAGRAM', publish };
