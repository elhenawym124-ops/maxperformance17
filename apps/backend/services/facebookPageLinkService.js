/**
 * Which connected page a Facebook link belongs to.
 *
 * A page has two numbers: the one in facebook.com/profile.php?id= is not its Page ID, so comparing them says nothing.
 * Facebook itself matches a link to its page (GET /?id=<link>), for a token that may see that page.
 */
const axios = require("axios");
const { getSharedPrismaClient } = require("./sharedDatabase");
const { resolvePageAccessTokenWithSystemUser } = require("./facebookSystemUserTokenService");
const { getMetaGraphApiBaseUrl } = require("../config/metaApi");

const PAGE_FIELDS =
  "id,name,about,description,category,website,phone,emails,single_line_address,followers_count,link";
const MAX_PAGE_TOKENS = 10;

const MESSAGES = {
  NOT_FACEBOOK: "ده مش لينك فيسبوك.",
  NOT_A_PAGE_LINK: "اللينك ده مش لينك صفحة. افتح الصفحة نفسها في المتصفح وابعت اللينك اللي في شريط العنوان.",
  SHARE_LINK:
    "لينك المشاركة مش بيوضح هو لأنهي صفحة. افتحه في المتصفح وابعت اللينك اللي هيظهر في شريط العنوان.",
  NO_CONNECTION: "مفيش حساب فيسبوك مربوط بالشركة، فمش ممكن نسأل فيسبوك عن اللينك.",
  CONNECTION_EXPIRED: "ربط فيسبوك بتاع الشركة انتهى ومحتاج يتجدد، فمش ممكن نسأل فيسبوك عن اللينك.",
  FACEBOOK_ERROR: "فيسبوك ما ردش دلوقتي. جرب تاني بعد شوية.",
  NOT_VISIBLE:
    "فيسبوك ما وضحش الصفحة دي للحسابات المربوطة بالشركة. ممكن تكون صفحة حد تاني أو صفحة لسه ما اتربطتش.",
  NOT_CONNECTED: "الصفحة دي ظاهرة لحساب فيسبوك المربوط، بس مش مربوطة بالشركة. اربطها عشان نقرأ بياناتها.",
};

// First parts of a path that are never a page's own name.
const NOT_PAGES = new Set([
  "ads", "events", "groups", "hashtag", "help", "login", "login.php", "marketplace", "photo", "photo.php", "reel",
  "search", "stories", "watch",
]);

/** The page's name or number in a link, or why there is none. */
function readPageLink(raw) {
  const text = String(raw || "").trim();
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch (_) {
    return { reason: "NOT_FACEBOOK" };
  }
  const host = url.hostname.toLowerCase();
  if (host === "fb.me") return { reason: "SHARE_LINK" };
  if (!/(^|\.)(facebook|fb)\.com$/.test(host)) return { reason: "NOT_FACEBOOK" };

  let parts;
  try {
    parts = decodeURIComponent(url.pathname).split("/").filter(Boolean);
  } catch (_) {
    return { reason: "NOT_A_PAGE_LINK" };
  }
  const first = (parts[0] || "").toLowerCase();
  const number = (value) => (/^\d+$/.test(value || "") ? { handle: value } : { reason: "NOT_A_PAGE_LINK" });

  if (first === "share") return { reason: "SHARE_LINK" };
  if (host === "business.facebook.com") return number(url.searchParams.get("asset_id"));
  if (["profile.php", "permalink.php", "story.php"].includes(first)) return number(url.searchParams.get("id"));
  if (["people", "pages", "p"].includes(first)) return number(/(\d+)$/.exec(parts[parts.length - 1])?.[1]);
  if (!first || NOT_PAGES.has(first)) return { reason: "NOT_A_PAGE_LINK" };
  // Older links end in the number: facebook.com/Some-Name-100064000000000
  return { handle: /-(\d{9,})$/.exec(parts[0])?.[1] || parts[0] };
}

async function graph(path, token, params) {
  const response = await axios.get(`${getMetaGraphApiBaseUrl()}/${path}`, {
    params: { ...params, access_token: token },
    timeout: 10_000,
  });
  return response.data;
}

/** Facebook's own answer, asked with each of the company's tokens until one may see the page. */
async function askFacebook(handle, tokens) {
  let reason = "CONNECTION_EXPIRED";
  for (const token of tokens) {
    try {
      const found = await graph("", token, { id: `https://www.facebook.com/${handle}`, fields: "id,name" });
      if (/^\d+$/.test(String(found?.id || ""))) return { id: String(found.id), name: found.name || null };
      if (reason !== "FACEBOOK_ERROR") reason = "NOT_VISIBLE";
    } catch (error) {
      const code = error.response?.data?.error?.code;
      if (!code) return { reason: "FACEBOOK_ERROR" };
      // 190: this token is dead. 10, 100, 200, 803: it may not see the page. Anything else (a limit) is no answer.
      if (code === 190) continue;
      if (![10, 100, 200, 803].includes(code)) reason = "FACEBOOK_ERROR";
      else if (reason !== "FACEBOOK_ERROR") reason = "NOT_VISIBLE";
    }
  }
  return { reason };
}

const unknown = (reason) => ({ status: "UNKNOWN", reason, message: MESSAGES[reason], page: null, posts: null });

async function readPageFromLink({ companyId, url, getCompanyToken }) {
  const { handle, reason } = readPageLink(url);
  if (reason) return unknown(reason);

  const pages = await getSharedPrismaClient().facebookPage.findMany({
    where: { companyId, status: "connected" },
    orderBy: { updatedAt: "desc" },
  });
  let pageId = pages.find((page) => page.pageId === handle)?.pageId;
  let name = null;
  if (!pageId) {
    const tokens = [
      await getCompanyToken(companyId),
      ...pages.slice(0, MAX_PAGE_TOKENS).map((page) => page.pageAccessToken),
    ].filter(Boolean);
    if (!tokens.length) return unknown("NO_CONNECTION");
    const found = await askFacebook(handle, [...new Set(tokens)]);
    if (found.reason) return unknown(found.reason);
    pageId = found.id;
    name = found.name;
  }

  const stored = pages.find((page) => page.pageId === pageId);
  if (!stored) {
    return {
      status: "ACCESSIBLE_BUT_NOT_CONNECTED",
      reason: "NOT_CONNECTED",
      message: MESSAGES.NOT_CONNECTED,
      page: { id: pageId, name },
      posts: null,
    };
  }

  const token = await resolvePageAccessTokenWithSystemUser(stored);
  const [details, posts] = await Promise.allSettled([
    graph(pageId, token, { fields: PAGE_FIELDS }),
    graph(`${pageId}/posts`, token, { fields: "message,created_time,permalink_url", limit: 5 }),
  ]);
  const failed = details.status === "rejected" || posts.status === "rejected";
  return {
    status: "CONNECTED",
    reason: failed ? "PARTLY_READ" : null,
    message: failed ? "الصفحة مربوطة، بس فيسبوك ما رجعش كل بياناتها." : null,
    page: details.status === "fulfilled" ? details.value : { id: pageId, name: stored.pageName || name },
    posts:
      posts.status === "fulfilled"
        ? (posts.value?.data || []).map((post) => ({
            text: (post.message || "").slice(0, 600),
            createdAt: post.created_time,
            link: post.permalink_url,
          }))
        : null,
  };
}

module.exports = { readPageLink, readPageFromLink };
