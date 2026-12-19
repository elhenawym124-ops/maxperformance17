/**
 * Mega (ميجا) Routes
 * مسارات الربط المباشر مع شركة ميجا
 */

const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const megaController = require('../controller/megaController');
const { rejectCrossCarrierBulk } = require('../middleware/rejectCrossCarrierBulk');

// خريطة تحويل حالات ميجا للحالات القانونية (قراءة فقط — لا تضيف حالات)
router.get('/status-map', verifyToken.authenticateToken, megaController.getStatusMap);

// قطاعات ميجا المتاحة (قراءة فقط)
router.get('/sectors', verifyToken.authenticateToken, megaController.getSectors);

// رابط الويب هوك بالتوكن السري + حالة الحماية
router.get('/webhook-config', verifyToken.authenticateToken, megaController.getWebhookConfig);

// معاينة قبل الإرسال: القطاع وتكلفة ميجا ومبلغ التحصيل (قراءة فقط)
router.get('/orders/:orderId/preview', verifyToken.authenticateToken, megaController.previewShipment);

// إنشاء بوليصة شحن لأوردر
router.post('/orders/:orderId/shipment', verifyToken.authenticateToken, megaController.createShipment);

// قراءة بوليصة الأوردر
router.get('/orders/:orderId/shipment', verifyToken.authenticateToken, megaController.getOrderShipment);

// طباعة بوليصة ميجا AWB
router.get('/orders/:orderId/waybill', verifyToken.authenticateToken, megaController.printWaybill);

// إنشاء بوالص شحن مجمعة
router.post('/bulk/create-shipments', verifyToken.authenticateToken, rejectCrossCarrierBulk('MEGA'), megaController.bulkCreateShipments);

// حالة بوليصة من النسخة المحلية (تحديثات ميجا تصل عبر الويب هوك فقط)
router.get('/track/:trackingNumber', verifyToken.authenticateToken, megaController.trackShipment);

module.exports = router;
