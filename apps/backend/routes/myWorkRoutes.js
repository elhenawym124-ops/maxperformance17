const express = require('express');
const verifyToken = require('../utils/verifyToken');
const { staffOnly } = require('../middleware/staffOnly');
const { readSection, SECTIONS } = require('../services/myWorkService');

const router = express.Router();
router.use(verifyToken.authenticateToken);
router.use(staffOnly());

/** What waits for the signed-in person in all their companies: messages, tasks or approvals. */
router.get('/:section', async (req, res) => {
  const { section } = req.params;
  if (!SECTIONS.includes(section)) return res.status(404).json({ success: false, message: 'القسم غير موجود' });
  // A key is given for one company; this answers for all of them.
  if (req.user.authType === 'USER_API_KEY') {
    return res.status(403).json({ success: false, code: 'SIGN_IN_REQUIRED', message: 'هذا المسار لا يعمل بمفتاح API' });
  }
  try {
    return res.json({ success: true, data: await readSection(req.user.id, section) });
  } catch (error) {
    console.error(`[MY-WORK] ${section} failed:`, error.message);
    return res.status(500).json({ success: false, message: 'تعذر تحميل البيانات' });
  }
});

module.exports = router;
