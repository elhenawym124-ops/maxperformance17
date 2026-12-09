/**
 * Internal customer routes — service-token only (ai-service → backend).
 *
 * Mounted at /api/v1/internal/customers. Kept in its own router so the agent
 * write surface stays isolated from the tenant-facing /api/v1/customers CRUD.
 */
const express = require('express');
const { requireServiceToken } = require('../utils/serviceTokenAuth');
const controller = require('../controller/internalCustomerUpsertController');

const router = express.Router();

router.post('/upsert-by-phone', requireServiceToken, controller.upsertByPhone);

module.exports = router;
