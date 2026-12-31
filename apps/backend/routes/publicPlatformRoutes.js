const express = require("express");
const router = express.Router();
const platformSiteHomepageController = require("../controller/platformSiteHomepageController");
const platformSiteMetaPixelController = require("../controller/platformSiteMetaPixelController");
const { isGoogleConfigured, getClientId } = require("../services/googleIdentity");

router.get("/homepage", platformSiteHomepageController.getPublicSettings);
router.get("/meta-pixel", platformSiteMetaPixelController.getPublicSettings);

// إعدادات دخول جوجل العامة — الـ Client ID مش سر (بيظهر في المتصفح أصلاً)،
// ولما GOOGLE_CLIENT_ID يفضل فاضي الزر بيختفي من الواجهة تلقائياً.
router.get("/google-auth", (req, res) => {
  const enabled = isGoogleConfigured();
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json({
    success: true,
    data: {
      enabled,
      clientId: enabled ? getClientId() : null,
    },
  });
});

module.exports = router;
