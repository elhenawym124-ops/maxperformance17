const express = require('express');
const verifyToken = require('../utils/verifyToken');
const { staffOnly } = require('../middleware/staffOnly');
const { readCompanies } = require('../services/myWorkService');

const router = express.Router();
router.use(verifyToken.authenticateToken);
router.use(staffOnly());

/** What the signed-in person may do in each company they work in. */
router.get('/companies', async (req, res) => {
  // A key is given for one company; this answers for all of them.
  if (req.user.authType === 'USER_API_KEY') {
    return res.status(403).json({ success: false, code: 'SIGN_IN_REQUIRED', message: 'هذا المسار لا يعمل بمفتاح API' });
  }
  try {
    return res.json({ success: true, data: await readCompanies(req.user.id) });
  } catch (error) {
    console.error('[MY-WORK] companies failed:', error.message);
    return res.status(500).json({ success: false, message: 'تعذر تحميل البيانات' });
  }
});

module.exports = router;
