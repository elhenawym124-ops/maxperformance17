const express = require('express');
const router = express.Router();
const controller = require('../controller/socialAutomationController');
const verifyToken = require('../utils/verifyToken');

router.use(verifyToken.authenticateToken);

router.get('/', controller.listRules);
router.post('/', controller.createRule);
router.put('/:id', controller.updateRule);
router.delete('/:id', controller.deleteRule);

router.get('/runs', controller.listRuns);
router.get('/opt-outs', controller.listOptOuts);

module.exports = router;
