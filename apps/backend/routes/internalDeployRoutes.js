const express = require('express');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const router = express.Router();
const { clearStorefrontHtmlCache } = require('../controller/storefrontHtmlController');
const { clearPlatformSeoHtmlCache } = require('../middleware/platformSeoMiddleware');

// 🔐 لا قيمة افتراضية في الكود (CWE-798) — لو DEPLOY_SECRET مش متظبط في البيئة
// ولا في .env، الإندبوينت مقفول تمامًا (403) مع تحذير صاخب.
const BACKEND_ENV_PATH = path.resolve(__dirname, '..', '.env');

// السر بيتحدد وقت الطلب (مش وقت تحميل الموديول) عشان أي متغير بيئة فاضي وارث
// من الديبلاوي/PM2 ما يحجبش السر الحقيقي المكتوب في /var/www/backend2/.env.
const resolveDeploySecret = (envPath = BACKEND_ENV_PATH) => {
  const fromProcess = String(process.env.DEPLOY_SECRET || '').trim();
  if (fromProcess) return fromProcess;
  try {
    if (!fs.existsSync(envPath)) return '';
    const parsed = dotenv.parse(fs.readFileSync(envPath));
    return String(parsed.DEPLOY_SECRET || '').trim();
  } catch (_) {
    return '';
  }
};

let warnedMissingDeploySecret = false;
const getDeploySecret = () => {
  const secret = resolveDeploySecret();
  if (!secret && !warnedMissingDeploySecret) {
    warnedMissingDeploySecret = true;
    console.warn('🚫 [INTERNAL] DEPLOY_SECRET غير متظبط في البيئة ولا في .env — /api/v1/internal/purge-cache مرفوض دائمًا (403). ظبطه في .env الإنتاجي عشان الديبلاوي يعرف ينضّف الكاش.');
  }
  return secret;
};

router.post('/purge-cache', (req, res) => {
  const crypto = require('crypto');
  const token = String(req.headers['x-deploy-secret'] || req.query.secret || '');
  const deploySecret = getDeploySecret();
  let keyOk = false;
  if (deploySecret.length > 0 && token.length === deploySecret.length) {
    try {
      keyOk = crypto.timingSafeEqual(Buffer.from(token), Buffer.from(deploySecret));
    } catch (_) {
      keyOk = false;
    }
  }

  if (!keyOk) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  clearStorefrontHtmlCache();
  clearPlatformSeoHtmlCache();
  console.log('✅ [INTERNAL] Both HTML caches purged via deploy endpoint');
  return res.json({ ok: true, message: 'HTML caches purged' });
});

module.exports = router;
// Test hook: pure resolver, no route/response shape change.
module.exports.resolveDeploySecret = resolveDeploySecret;
