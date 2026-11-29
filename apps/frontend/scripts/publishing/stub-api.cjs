/**
 * Stub API for the publishing-hub UI test.
 * Implements only the endpoints the app needs to boot + the /social-publishing contract.
 * Run: node scratch/stub-social-api.js [port]
 */

const http = require('http');

const PORT = Number(process.argv[2] || 5399);

const user = {
  id: 'usr_test',
  email: 'qa@maxp.online',
  firstName: 'QA',
  lastName: 'Tester',
  role: 'COMPANY_ADMIN',
  companyId: 'cmp_test',
  isEmailVerified: true,
  company: { id: 'cmp_test', name: 'شركة اختبار', slug: 'qa-company', isActive: true },
};

const blocks = [
  {
    platform: 'FACEBOOK',
    label: 'فيسبوك',
    available: true,
    reason: null,
    targets: [
      { ref: 'page_1', name: 'صفحة ماكس', detail: 'IG: maxp.ig' },
      { ref: 'page_2', name: 'صفحة سوان', detail: 'connected' },
    ],
  },
  {
    platform: 'INSTAGRAM',
    label: 'انستجرام',
    available: true,
    reason: null,
    targets: [{ ref: 'ig_1', name: 'maxp.ig', detail: 'صفحة ماكس' }],
  },
  {
    platform: 'TIKTOK',
    label: 'تيك توك',
    available: true,
    reason: null,
    targets: [{ ref: 'open_1', name: 'maxp', detail: 'connected' }],
  },
  {
    platform: 'YOUTUBE',
    label: 'يوتيوب',
    available: false,
    reason: 'لا توجد قناة يوتيوب مربوطة',
    targets: [],
  },
  {
    platform: 'TELEGRAM',
    label: 'تلجرام',
    available: true,
    reason: null,
    targets: [{ ref: 'cfg_1|-100123', name: 'قناة ماكس', detail: 'قناة' }],
  },
  {
    platform: 'WHATSAPP',
    label: 'واتساب',
    available: true,
    reason: null,
    targets: [{ ref: 'sess_1|1203630@g.us', name: 'جروب العملاء', detail: 'رقم المبيعات · جروب' }],
  },
];

const posts = [];
let seq = 0;

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function decorate(post) {
  const total = post.targets.length;
  const published = post.targets.filter((t) => t.status === 'PUBLISHED').length;
  const failed = post.targets.filter((t) => t.status === 'FAILED').length;
  if (post.status === 'PUBLISHING' && published + failed >= total) {
    post.status = published === total ? 'PUBLISHED' : published > 0 ? 'PARTIAL' : 'FAILED';
    if (post.status !== 'FAILED') post.publishedAt = new Date().toISOString();
  }
  return post;
}

function createPost(body) {
  const now = new Date().toISOString();
  const targets = (body.targets || []).map((target) => ({
    id: `spt_${++seq}`,
    platform: String(target.platform).toUpperCase(),
    targetRef: target.ref,
    targetName: target.name || target.ref,
    status: 'PENDING',
    externalId: null,
    permalink: null,
    errorMessage: null,
    attempts: 0,
    publishedAt: null,
  }));
  const scheduledAt = body.scheduledAt || null;
  const post = {
    id: `sp_${++seq}`,
    body: body.body || '',
    linkUrl: body.linkUrl || null,
    mediaUrls: body.mediaUrls || [],
    status: scheduledAt && new Date(scheduledAt) > new Date() ? 'SCHEDULED' : 'PUBLISHING',
    scheduledAt,
    publishedAt: null,
    createdAt: now,
    targets,
  };
  posts.unshift(post);

  if (post.status === 'PUBLISHING') {
    setTimeout(() => {
      post.targets.forEach((target, index) => {
        target.attempts = 1;
        if (target.platform === 'TIKTOK') {
          target.status = 'FAILED';
          target.errorMessage = 'تيك توك يحتاج فيديو برابط عام للتحميل';
        } else {
          target.status = 'PUBLISHED';
          target.externalId = `ext_${index + 1}`;
          target.permalink = target.platform === 'FACEBOOK' ? 'https://www.facebook.com/ext_1' : null;
          target.publishedAt = new Date().toISOString();
        }
      });
      decorate(post);
    }, 1200);
  }
  return post;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;
  console.log(`[stub] ${req.method} ${pathname}`);

  if (req.method === 'OPTIONS') return json(res, 204, {});

  if (pathname === '/api/v1/auth/login' || pathname === '/auth/login') {
    return json(res, 200, {
      success: true,
      user,
      data: {
        token: 'stub-access-token',
        refreshToken: 'stub-refresh-token',
        user,
      },
    });
  }
  if (pathname === '/api/v1/auth/me' || pathname === '/auth/me' || pathname === '/api/v1/auth/profile') {
    return json(res, 200, { success: true, user, data: { user } });
  }

  if (pathname === '/api/v1/social-publishing/targets') {
    return json(res, 200, { success: true, data: blocks });
  }
  if (pathname === '/api/v1/social-publishing/stats') {
    const byPlatform = blocks.map((block) => {
      const all = posts.flatMap((post) => post.targets).filter((t) => t.platform === block.platform);
      return {
        platform: block.platform,
        count: all.length,
        published: all.filter((t) => t.status === 'PUBLISHED').length,
        failed: all.filter((t) => t.status === 'FAILED').length,
      };
    });
    return json(res, 200, {
      success: true,
      data: {
        total: posts.length,
        scheduled: posts.filter((post) => post.status === 'SCHEDULED').length,
        published: posts.filter((post) => post.status === 'PUBLISHED' || post.status === 'PARTIAL').length,
        failed: posts.filter((post) => post.status === 'FAILED').length,
        byPlatform,
      },
    });
  }
  if (pathname === '/api/v1/social-publishing/posts' && req.method === 'GET') {
    const status = url.searchParams.get('status');
    const page = Number(url.searchParams.get('page') || 1);
    const limit = Number(url.searchParams.get('limit') || 20);
    const filtered = posts.filter((post) => !status || status === 'ALL' || post.status === status);
    return json(res, 200, {
      success: true,
      data: filtered.slice((page - 1) * limit, page * limit).map(decorate),
      pagination: { page, limit, total: filtered.length, totalPages: 1 },
    });
  }
  if (pathname === '/api/v1/social-publishing/posts' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body.body && !(body.mediaUrls || []).length) {
      return json(res, 400, { success: false, error: 'اكتب نص المنشور أو أضف صورة/فيديو' });
    }
    return json(res, 200, { success: true, data: createPost(body) });
  }

  const postMatch = pathname.match(/^\/api\/v1\/social-publishing\/posts\/([^/]+)(?:\/(publish|cancel|retry))?$/);
  if (postMatch) {
    const post = posts.find((item) => item.id === postMatch[1]);
    if (!post) return json(res, 404, { success: false, error: 'المنشور غير موجود' });
    const action = postMatch[2];
    if (req.method === 'DELETE') {
      posts.splice(posts.indexOf(post), 1);
      return json(res, 200, { success: true });
    }
    if (action === 'publish') {
      post.status = 'PUBLISHING';
      return json(res, 200, { success: true, data: decorate(post) });
    }
    if (action === 'cancel') {
      post.status = 'CANCELLED';
      post.targets.forEach((target) => {
        if (target.status === 'PENDING' || target.status === 'PUBLISHING') target.status = 'CANCELLED';
      });
      return json(res, 200, { success: true, data: post });
    }
    if (action === 'retry') {
      post.targets.filter((t) => t.status === 'FAILED').forEach((target) => {
        target.status = 'PUBLISHED';
        target.errorMessage = null;
        target.externalId = 'ext_retry';
      });
      post.status = 'PUBLISHED';
      post.publishedAt = new Date().toISOString();
      return json(res, 200, { success: true, data: post });
    }
    return json(res, 200, { success: true, data: post });
  }

  if (pathname.startsWith('/api/v1/uploads/media') || pathname === '/api/v1/uploads/media') {
    return json(res, 200, {
      success: true,
      data: { url: '/uploads/media/qa-image.jpg', fullUrl: 'https://maxp.online/uploads/media/qa-image.jpg', type: 'image' },
    });
  }

  // Everything else the shell asks for during boot: answer with an empty success envelope.
  return json(res, 200, { success: true, data: [], user });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[stub] listening on http://127.0.0.1:${PORT}`);
});
