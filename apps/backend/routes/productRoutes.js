const express = require('express');
const router = express.Router();
const productController = require('../controller/productController');
const volumeDiscountController = require('../controller/volumeDiscountController');
const presentationController = require('../controller/productPresentationController');
const productConversionController = require('../controller/productConversionController');
const verifyToken = require("../utils/verifyToken")
const { requireDbPermission } = require('../middleware/rbacMiddleware');
const { hideProductCost } = require('../middleware/productCostAccess');

const signedIn = [verifyToken.authenticateToken, hideProductCost];

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, '../uploads');
const productsDir = path.join(uploadsDir, 'products');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

if (!fs.existsSync(productsDir)) {
  fs.mkdirSync(productsDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, productsDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = uuidv4();
    const extension = path.extname(file.originalname);
    cb(null, `variant-${uniqueSuffix}${extension}`);
  }
});

const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed!'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  }
});

// Specific routes must come before parameterized routes
router.get('/', signedIn, requireDbPermission('products.view'), productController.getAllProducts);
router.post('/', signedIn, requireDbPermission('products.create'), productController.createProduct);
router.delete('/bulk/delete', signedIn, requireDbPermission('products.delete'), productController.deleteAllProducts);
router.patch('/bulk/visibility', signedIn, requireDbPermission('products.edit'), productController.bulkUpdateVisibility);
router.patch('/bulk/affiliate-visibility', signedIn, requireDbPermission('products.edit'), productController.bulkUpdateAffiliateVisibility);
router.patch('/bulk/track-inventory', signedIn, requireDbPermission('products.edit'), productController.bulkUpdateTrackInventory);
router.patch('/bulk/price', signedIn, requireDbPermission('products.edit'), productController.bulkUpdatePrice);
router.patch('/bulk/status', signedIn, requireDbPermission('products.edit'), productController.bulkUpdateStatus);
router.patch('/bulk/stock', signedIn, requireDbPermission('products.edit'), productController.bulkUpdateStock);
router.post('/bulk-import', signedIn, requireDbPermission('products.create'), productController.bulkImport);
router.post('/import', signedIn, requireDbPermission('products.create'), productController.importProducts);
// 🛡️ Product Audit Routes (Immutable)
router.get('/audit', signedIn, requireDbPermission('products.view'), productController.getAuditLogs);
router.all('/audit', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return res.status(405).json({ success: false, message: 'سجل التعديلات غير قابل للتعديل أو الحذف' });
  }
  next();
});
router.all('/audit/:auditId', (req, res) => {
  return res.status(405).json({ success: false, message: 'سجل التعديلات غير قابل للتعديل أو الحذف' });
});
router.get('/categories', signedIn, requireDbPermission('products.view'), productController.getCategory);
router.post('/categories', signedIn, requireDbPermission('products.create'), upload.single('image'), productController.createNewCategory);
router.put('/categories/:id', signedIn, requireDbPermission('products.edit'), upload.single('image'), productController.updateCategory);
router.delete('/categories/:id', signedIn, requireDbPermission('products.delete'), productController.deleteCategory);
router.post('/categories/:id/move-products', signedIn, requireDbPermission('products.edit'), productController.moveCategoryProducts);
router.post('/visual-search', signedIn, requireDbPermission('products.view'), upload.single('image'), productController.visualSearchProduct);
router.post('/:id/duplicate', signedIn, requireDbPermission('products.create'), productController.duplicateProduct);
router.get('/:id/volume-discounts', signedIn, requireDbPermission('products.view'), volumeDiscountController.getVolumeDiscounts);
router.post('/:id/volume-discounts', signedIn, requireDbPermission('products.edit'), volumeDiscountController.createVolumeDiscount);
router.put('/:id/volume-discounts/:discountId', signedIn, requireDbPermission('products.edit'), volumeDiscountController.updateVolumeDiscount);
router.delete('/:id/volume-discounts/:discountId', signedIn, requireDbPermission('products.delete'), volumeDiscountController.deleteVolumeDiscount);

// Product History (Audit)
router.get('/:id/history', signedIn, requireDbPermission('products.view'), productController.getProductHistory);
router.all('/:id/history', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return res.status(405).json({ success: false, message: 'سجل التعديلات غير قابل للتعديل أو الحذف' });
  }
  next();
});
router.all('/:id/history/:historyId', (req, res) => {
  return res.status(405).json({ success: false, message: 'سجل التعديلات غير قابل للتعديل أو الحذف' });
});

// Parameterized routes must come after specific routes
router.post('/:id/workflow', signedIn, requireDbPermission('products.edit'), productController.updateProductWorkflow);
router.get('/:id', signedIn, requireDbPermission('products.view'), productController.getSingleProduct);
router.patch('/:id', signedIn, requireDbPermission('products.edit'), productController.updateSingleProduct);
router.delete('/:id', signedIn, requireDbPermission('products.delete'), productController.deleteSingleProduct);

// سلة المحذوفات - Trash routes
router.get('/trash/all', signedIn, requireDbPermission('products.view'), productController.getDeletedProducts);
router.post('/:id/restore', signedIn, requireDbPermission('products.edit'), productController.restoreProduct);
router.delete('/:id/permanent', signedIn, requireDbPermission('products.delete'), productController.permanentDeleteProduct);

// Product images routes
router.post('/:id/images', signedIn, requireDbPermission('products.edit'), upload.any(), productController.uploadProductImages);
router.post('/:id/images/url', signedIn, requireDbPermission('products.edit'), productController.addImageToProduct);
router.delete('/:id/images', signedIn, requireDbPermission('products.delete'), productController.deleteImageFromOneProduct);

// Product variants routes
router.post('/:id/variants', signedIn, requireDbPermission('products.create'), productController.createProductVariant);
router.get('/:id/variants', signedIn, requireDbPermission('products.view'), productController.getProductVariants);
router.put('/:id/variants/:variantId', signedIn, requireDbPermission('products.edit'), productController.updateProductVariant);
router.delete('/:id/variants/:variantId', signedIn, requireDbPermission('products.delete'), productController.deleteProductVariant);

// Variant images routes (variantId in URL)
router.post('/:id/variants/:variantId/images', signedIn, requireDbPermission('products.edit'), productController.addImageToVariant);
router.delete('/:id/variants/:variantId/images', signedIn, requireDbPermission('products.delete'), productController.deleteImageFromVariant);

// Variant images routes (variantId in body) - receives imageUrl in JSON
router.post('/:id/variant-images', signedIn, requireDbPermission('products.edit'), productController.addImageToVariantFromBody);

// Product presentation routes
router.post('/:id/presentations', signedIn, requireDbPermission('products.create'), presentationController.createPresentation);
router.get('/:id/presentations', signedIn, requireDbPermission('products.view'), presentationController.getPresentations);
router.get('/:id/presentations/:presentationId', signedIn, requireDbPermission('products.view'), presentationController.getSinglePresentation);
router.put('/:id/presentations/:presentationId', signedIn, requireDbPermission('products.edit'), presentationController.updatePresentation);
router.delete('/:id/presentations/:presentationId', signedIn, requireDbPermission('products.delete'), presentationController.deletePresentation);

// تحويل منتج مستقل (مكرر) إلى عرض تقديمي تابع لمنتج أصلي
router.post('/:id/convert-to-presentation', signedIn, requireDbPermission('products.edit'), productConversionController.convertProductToPresentation);

// تحويل جماعي: عدة منتجات مكررة إلى عروض تقديمية تابعين لمنتج أصلي واحد
router.post('/convert-bulk-to-presentations', signedIn, requireDbPermission('products.edit'), productConversionController.convertBulkProductsToPresentations);

module.exports = router;
