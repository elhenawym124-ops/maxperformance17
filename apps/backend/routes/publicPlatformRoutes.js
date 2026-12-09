const express = require("express");
const router = express.Router();
const platformSiteHomepageController = require("../controller/platformSiteHomepageController");
const platformSiteMetaPixelController = require("../controller/platformSiteMetaPixelController");
const { getSigninConfig } = require("../services/googleSignin");

router.get("/homepage", platformSiteHomepageController.getPublicSettings);
router.get("/meta-pixel", platformSiteMetaPixelController.getPublicSettings);

// إعدادات دخول جوجل العامة — الـ Client ID مش سر (بيظهر في المتصفح أصلاً)،
// ولما الإعداد ناقص الزر بيختفي من الواجهة تلقائياً.
router.get("/google-auth", (req, res) => {
  const { enabled, clientId } = getSigninConfig();
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json({
    success: true,
    data: {
      enabled,
      mode: enabled ? "redirect" : null,
      clientId: clientId || null,
      startUrl: enabled ? "/auth/google/start" : null,
    },
  });
});

module.exports = router;
