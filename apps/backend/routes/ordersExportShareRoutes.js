const express = require('express');
const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const verifyToken = require('../utils/verifyToken');
const { requireDbPermission } = require('../middleware/rbacMiddleware');
const { isMerchantUser } = require('../utils/merchantAccountScope');

const router = express.Router();

const EXPORT_DIR = process.env.MAXP_ORDERS_EXPORT_DIR
  ? path.resolve(process.env.MAXP_ORDERS_EXPORT_DIR)
  : path.join(os.tmpdir(), 'maxp-orders-exports');
const EXPORT_TTL_MS = 10 * 60 * 1000;
const MAX_EXPORT_BYTES = 8 * 1024 * 1024;
const MAX_BASE64_LENGTH = Math.ceil(MAX_EXPORT_BYTES / 3) * 4 + 4;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const XLSX_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

const ensureExportDir = () => fs.mkdir(EXPORT_DIR, { recursive: true });

const cleanupExpiredExports = async () => {
  try {
    const entries = await fs.readdir(EXPORT_DIR);
    const now = Date.now();
    await Promise.all(
      entries
        .filter((entry) => entry.endsWith('.xlsx'))
        .map(async (entry) => {
          const filePath = path.join(EXPORT_DIR, entry);
          try {
            const stat = await fs.stat(filePath);
            if (now - stat.mtimeMs > EXPORT_TTL_MS) {
              await fs.unlink(filePath);
            }
          } catch {
            // Another request may have removed it; ignore.
          }
        }),
    );
  } catch {
    // The directory may not exist yet; the next upload creates it.
  }
};

// The workbook is generated in the client from rows the user can already see,
// so keep the same access level as the orders list. Merchants bypass the DB
// permission check exactly like they do on the main orders router.
const requireOrdersViewAccess = (req, res, next) => {
  if (isMerchantUser(req.user)) return next();
  return requireDbPermission('orders.view')(req, res, next);
};

router.post(
  '/package',
  verifyToken.authenticateToken,
  verifyToken.requireCompanyAccess,
  requireOrdersViewAccess,
  async (req, res) => {
    try {
      const rawBase64 = req.body?.contentBase64;
      if (typeof rawBase64 !== 'string' || !rawBase64.trim()) {
        return res.status(400).json({ success: false, message: 'ملف التصدير مطلوب' });
      }

      const base64 = rawBase64.trim().replace(/^data:[^;]+;base64,/, '');
      if (base64.length > MAX_BASE64_LENGTH) {
        return res.status(413).json({ success: false, message: 'حجم ملف التصدير كبير جدًا' });
      }

      const buffer = Buffer.from(base64, 'base64');
      if (
        buffer.length === 0 ||
        buffer.length > MAX_EXPORT_BYTES ||
        !buffer.subarray(0, 4).equals(XLSX_MAGIC)
      ) {
        return res.status(400).json({ success: false, message: 'ملف التصدير غير صالح' });
      }

      await ensureExportDir();
      const token = crypto.randomBytes(32).toString('hex');
      await fs.writeFile(path.join(EXPORT_DIR, `${token}.xlsx`), buffer, {
        mode: 0o600,
      });
      void cleanupExpiredExports();

      return res.status(201).json({
        success: true,
        data: { path: `/api/v1/orders-export/package/${token}` },
      });
    } catch (error) {
      console.error('❌ [ORDERS-EXPORT] Failed to stage export:', error.message);
      return res.status(500).json({ success: false, message: 'تعذر تجهيز ملف التصدير' });
    }
  },
);

router.get('/package/:token', async (req, res) => {
  const token = String(req.params.token || '');
  if (!TOKEN_PATTERN.test(token)) {
    return res.status(404).json({ success: false, message: 'رابط التصدير غير موجود' });
  }

  const filePath = path.join(EXPORT_DIR, `${token}.xlsx`);
  try {
    const stat = await fs.stat(filePath);
    if (Date.now() - stat.mtimeMs > EXPORT_TTL_MS) {
      await fs.unlink(filePath).catch(() => {});
      return res.status(410).json({
        success: false,
        message: 'انتهت صلاحية رابط التصدير، أعد المحاولة',
      });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    return res.download(
      filePath,
      `orders-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return res.status(404).json({ success: false, message: 'رابط التصدير غير موجود' });
    }
    console.error('❌ [ORDERS-EXPORT] Failed to serve export:', error.message);
    return res.status(500).json({ success: false, message: 'تعذر تحميل ملف التصدير' });
  }
});

module.exports = router;
