const signatureService = require('../services/social/socialSignatureService');

function companyIdOf(req) {
  return req.user?.companyId || null;
}

function fail(res, error, fallback) {
  if (error?.code === 'NOT_FOUND') {
    return res.status(404).json({ success: false, error: error.message });
  }
  if (error?.code === 'VALIDATION') {
    return res.status(400).json({ success: false, error: error.message });
  }
  console.error('[SOCIAL-SIGNATURE]', error?.message || error);
  return res.status(500).json({ success: false, error: fallback });
}

const listSignatures = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await signatureService.listSignatures(companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل التوقيعات');
  }
};

const createSignature = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await signatureService.createSignature(companyId, req.body || {});
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر حفظ التوقيع');
  }
};

const updateSignature = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await signatureService.updateSignature(companyId, req.params.id, req.body || {});
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحديث التوقيع');
  }
};

const deleteSignature = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await signatureService.deleteSignature(companyId, req.params.id);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر حذف التوقيع');
  }
};

module.exports = {
  listSignatures,
  createSignature,
  updateSignature,
  deleteSignature,
};
