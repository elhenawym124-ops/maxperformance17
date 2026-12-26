const express = require('express');
const router = express.Router();
const whatsappAutomationController = require('../controller/whatsappAutomationController');

const verifyToken = require('../utils/verifyToken');
const { checkAppAccess } = require('../middleware/checkAppAccess');

// Keep explicit auth and WhatsApp subscription guard on these routes
router.use(verifyToken.authenticateToken);
router.use(checkAppAccess('whatsapp-business'));

// Flows management
router.get('/flows', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.getFlows(req, res));
router.post('/flows', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.createFlow(req, res));
router.post('/flows/preset', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.createPresetFlow(req, res));
router.put('/flows/:id', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.updateFlow(req, res));
router.delete('/flows/:id', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.deleteFlow(req, res));

// Steps management
router.get('/flows/:flowId/steps', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.getFlowSteps(req, res));
router.post('/flows/:flowId/steps', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.upsertStep(req, res));
router.delete('/steps/:id', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.deleteStep(req, res));

// Journeys monitoring
router.get('/journeys', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.getJourneys(req, res));
router.post('/journeys/re-enroll', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.reEnrollJourney(req, res));

// Unified Journey Cockpit
router.get('/unified-overview', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.getUnifiedOverview(req, res));
router.post('/engines/:engineKey/toggle', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.toggleEngine(req, res));
router.post('/test-send', verifyToken.authenticateToken, (req, res) => whatsappAutomationController.sendTestStep(req, res));

// Proactive Overdue Sweeper (Unanswered SLA + Human Handover Watchdog + Silent Leads + Delayed Orders)
const overdueSweeperService = require('../services/whatsapp/overdueSweeperService');

router.get('/overdue/unanswered', async (req, res) => {
  try {
    const companyId = req.user?.companyId || req.query.companyId;
    const data = await overdueSweeperService.findUnansweredConversations({
      companyId,
      minutesThreshold: Number(req.query.minutesThreshold) || 30,
      includeHumanOverdue: req.query.includeHumanOverdue !== 'false',
      limit: Number(req.query.limit) || 25,
    });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/overdue/recipes', async (req, res) => {
  try {
    const recipes = await overdueSweeperService.listSweeperRecipes(req.user.companyId);
    res.json({ success: true, data: recipes });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/overdue/recipes/toggle', async (req, res) => {
  try {
    const result = await overdueSweeperService.toggleSweeperRecipe({
      companyId: req.user.companyId,
      ...req.body,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

router.post('/overdue/sweep-run', async (req, res) => {
  try {
    const result = await overdueSweeperService.executeOverdueSweep({
      companyId: req.user.companyId,
      recipeKey: req.body?.recipeKey,
      executionMode: req.body?.executionMode,
      minutesThreshold: req.body?.minutesThreshold,
      limit: Number(req.body?.limit) || 20,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
});

module.exports = router;
