/**
 * Marketing Plans Routes — خطط الحاسبات والأهداف
 * /api/v1/marketing-plans
 */

const express = require("express");
const router = express.Router();
const verifyToken = require("../utils/verifyToken");
const marketingPlanController = require("../controller/marketingPlanController");

router.use(verifyToken.authenticateToken);

router.get("/", marketingPlanController.listPlans);
router.post("/", marketingPlanController.createPlan);
router.get("/:id", marketingPlanController.getPlan);
router.patch("/:id", marketingPlanController.updatePlan);
router.delete("/:id", marketingPlanController.deletePlan);

module.exports = router;
