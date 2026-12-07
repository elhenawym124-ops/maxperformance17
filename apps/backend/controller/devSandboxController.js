'use strict';

/**
 * @module devSandboxController
 * @description Shared HTTP handlers for Developer Sandbox Stores used by both
 * /api/v1/theme-developer/sandbox-stores and /api/v1/developer/sandbox-stores.
 */

const devSandboxService = require('../services/devSandboxService');

const resolveUserId = (req) => req.user?.id || req.user?.userId || null;

const sendSandboxError = (res, error, fallbackMessage) => {
  const status = error?.statusCode || 500;
  return res.status(status).json({
    success: false,
    code: error?.code || 'SANDBOX_ERROR',
    message: error?.message || fallbackMessage,
  });
};

const listSandboxStores = async (req, res) => {
  try {
    const stores = await devSandboxService.listSandboxStores(resolveUserId(req));
    return res.json({ success: true, stores });
  } catch (error) {
    return sendSandboxError(res, error, 'تعذر تحميل متاجر التطوير');
  }
};

const createSandboxStore = async (req, res) => {
  try {
    const body = req.body || {};
    const store = await devSandboxService.createSandboxStore({
      ownerUserId: resolveUserId(req),
      storeName: body.storeName,
      slugPrefix: body.slugPrefix,
      preset: body.preset,
      purpose: body.purpose,
    });
    return res.status(201).json({
      success: true,
      message: 'تم إنشاء متجر التطوير (Sandbox) وبذر البيانات التجريبية بنجاح',
      store,
    });
  } catch (error) {
    return sendSandboxError(res, error, 'تعذر إنشاء متجر التطوير');
  }
};

const seedSandboxStore = async (req, res) => {
  try {
    const store = await devSandboxService.reseedSandboxStore(resolveUserId(req), req.params.id);
    return res.json({
      success: true,
      message: 'تم تحديث البيانات التجريبية لمتجر التطوير بنجاح',
      store,
    });
  } catch (error) {
    return sendSandboxError(res, error, 'تعذر إعادة بذر متجر التطوير');
  }
};

const archiveSandboxStore = async (req, res) => {
  try {
    const archived = await devSandboxService.archiveSandboxStore(resolveUserId(req), req.params.id);
    if (!archived) {
      return res.status(404).json({
        success: false,
        code: 'SANDBOX_NOT_FOUND',
        message: 'متجر التطوير غير موجود',
      });
    }
    return res.json({ success: true, archived: true });
  } catch (error) {
    return sendSandboxError(res, error, 'تعذر أرشفة متجر التطوير');
  }
};

module.exports = {
  listSandboxStores,
  createSandboxStore,
  seedSandboxStore,
  archiveSandboxStore,
};
