const express = require('express');
const router = express.Router();
const controller = require('../controller/socialSignatureController');
const verifyToken = require('../utils/verifyToken');

router.use(verifyToken.authenticateToken);

router.get('/', controller.listSignatures);
router.post('/', controller.createSignature);
router.put('/:id', controller.updateSignature);
router.delete('/:id', controller.deleteSignature);

module.exports = router;
