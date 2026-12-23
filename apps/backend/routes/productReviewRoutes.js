const express = require('express');
const router = express.Router();
const productReviewController = require('../controller/productReviewController');
const { authenticateToken } = require('../utils/verifyToken');

/**
 * 🔐 Admin Routes للتقييمات والمراجعات (Protected)
 * Note: These routes are mounted at /api/v1/reviews in server.js
 * globalSecurity only checks the signature of the token; authenticateToken checks who it belongs to.
 */
router.use(authenticateToken);

// Get all reviews (Admin)
router.get('/', productReviewController.getAllReviews);

// Bulk Action (Admin) - Must be before dynamic routes
router.post('/bulk-action', productReviewController.bulkAction);

// Approve review (Admin)
router.put('/:reviewId/approve', productReviewController.approveReview);

// Reject review (Admin)
router.put('/:reviewId/reject', productReviewController.rejectReview);

// Delete review (Admin)
router.delete('/:reviewId', productReviewController.deleteReview);

module.exports = router;

