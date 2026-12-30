const express = require('express');
const router = express.Router();
const controller = require('../controller/educationDemoDayController');
const registrationsController = require('../controller/educationRegistrationsController');
const confirmationController = require('../controller/educationDemoLeadConfirmationController');
const moveController = require('../controller/educationDemoDayMoveController');
const locationController = require('../controller/educationDemoDayLocationController');
const attendanceController = require('../controller/educationDemoDayAttendanceController');
const verifyToken = require('../utils/verifyToken');
const requireEducationAppInstalled = require('../middleware/requireEducationAppInstalled');
const { requireDbPermission } = require('../middleware/rbacMiddleware');
const { createRateLimiter } = require('../middleware/rateLimiter');

// Public routes (External landing registration)
const publicLimiter = createRateLimiter();
router.get('/public/upcoming', publicLimiter, controller.getPublicUpcomingDemoDays);
// زر «مكان الورشة / لينك الأونلاين» في قوالب واتساب — لازم قبل /public/:id
router.get('/public/join/:id', publicLimiter, controller.redirectDemoDayJoin);
router.post('/public/request', publicLimiter, registrationsController.createPublicDemoDayRequest);
router.get('/public/:id', publicLimiter, controller.getPublicDemoDay);
router.post('/public/:id/register', publicLimiter, controller.registerPublicAttendee);

// Authenticated Admin routes
router.use(verifyToken.authenticateToken, requireEducationAppInstalled);

// Attribution Analytics & Configuration (MUST be before /:id)
router.get('/analytics/attribution', requireDbPermission(['education.view', 'education.reports.view']), controller.getAttributionAnalytics);
router.get('/export/attendees', requireDbPermission(['education.view', 'education.demoday.manage']), controller.exportDemoDayAttendees);
router.get('/config/age-levels', requireDbPermission(['education.view', 'education.demoday.manage']), controller.getAgeLevels);
router.post('/credentials/generate', requireDbPermission('education.demoday.manage'), controller.generateCredentialsEndpoint);

// Unified Registrations Board & Demo Day Waitlist Requests (MUST be before /:id)
router.get('/registrations', requireDbPermission(['education.view', 'education.demoday.manage']), registrationsController.getUnifiedRegistrations);
router.put('/registrations/:kind/:id/status', requireDbPermission('education.demoday.manage'), registrationsController.updateRegistrationFollowUpStatus);
router.put('/registrations/:kind/:id/assignee', requireDbPermission('education.demoday.manage'), registrationsController.assignRegistrationAssignee);
router.get('/lead-distribution/settings', requireDbPermission(['education.view', 'education.demoday.manage']), registrationsController.getLeadDistributionSettings);
router.put('/lead-distribution/settings', requireDbPermission('education.demoday.manage'), registrationsController.updateLeadDistributionSettings);
router.post('/lead-distribution/run', requireDbPermission('education.demoday.manage'), registrationsController.runLeadDistribution);
router.post('/lead-distribution/bulk-assign', requireDbPermission('education.demoday.manage'), confirmationController.bulkAssignLeads);
router.post('/lead-distribution/rebalance', requireDbPermission('education.demoday.manage'), confirmationController.rebalanceAgentLeads);
router.post('/lead-distribution/simulate', requireDbPermission('education.demoday.manage'), confirmationController.simulateDistribution);

// Confirmation queue & call cycle (MUST be before /:id)
router.get('/confirmation/queue', requireDbPermission(['education.view', 'education.demoday.manage']), confirmationController.getConfirmationQueue);
router.get('/confirmation/workload', requireDbPermission('education.demoday.manage'), confirmationController.getConfirmationWorkload);
router.get('/confirmation/stats', requireDbPermission('education.demoday.manage'), confirmationController.getConfirmationStats);
router.get('/confirmation/calls/:kind/:id', requireDbPermission(['education.view', 'education.demoday.manage']), confirmationController.getLeadHistory);
router.post('/confirmation/log-call', requireDbPermission(['education.view', 'education.demoday.manage']), confirmationController.logLeadCall);
router.post('/confirmation/confirm', requireDbPermission(['education.view', 'education.demoday.manage']), confirmationController.confirmLead);
router.post('/confirmation/cancel', requireDbPermission(['education.view', 'education.demoday.manage']), confirmationController.cancelLead);
router.get('/requests', requireDbPermission(['education.view', 'education.demoday.manage']), registrationsController.listDemoDayRequests);
router.post('/requests', requireDbPermission('education.demoday.manage'), registrationsController.createDemoDayRequest);
// An employee may place their own leads after confirming them; the controller checks the owner
router.post('/requests/assign', requireDbPermission(['education.view', 'education.demoday.manage']), registrationsController.assignDemoDayRequests);
router.post('/requests/:requestId/assign', requireDbPermission('education.demoday.manage'), registrationsController.assignDemoDayRequests);
router.delete('/requests/:requestId', requireDbPermission('education.demoday.manage'), registrationsController.deleteDemoDayRequest);

// Events CRUD
router.get('/', requireDbPermission(['education.view', 'education.demoday.manage']), controller.getAllDemoDays);
router.post('/', requireDbPermission('education.demoday.manage'), controller.createDemoDay);
router.get('/:id/export', requireDbPermission(['education.view', 'education.demoday.manage']), controller.exportDemoDayAttendees);
router.get('/:id', requireDbPermission(['education.view', 'education.demoday.manage']), controller.getDemoDayById);
router.put('/:id', requireDbPermission('education.demoday.manage'), controller.updateDemoDay);
router.delete('/:id', requireDbPermission('education.demoday.manage'), controller.deleteDemoDay);

// Broadcast WhatsApp Reminder + حالة رسائل الواتساب
router.post('/:id/broadcast-reminder', requireDbPermission('education.demoday.manage'), controller.broadcastReminder);
router.post('/:id/broadcast-location', requireDbPermission('education.demoday.manage'), locationController.broadcastLocationLink);
router.get('/:id/whatsapp-status', requireDbPermission(['education.view', 'education.demoday.manage']), controller.getDemoDayWhatsappStatus);
router.post('/:id/test-message', requireDbPermission('education.demoday.manage'), controller.sendDemoDayTestMessage);

// Attendees & Lead Conversion
router.post('/:id/attendees', requireDbPermission('education.demoday.manage'), controller.registerAttendee);
router.post('/:id/attendance', requireDbPermission('education.demoday.manage'), attendanceController.markAttendance);
router.put('/attendees/:attendeeId', requireDbPermission('education.demoday.manage'), controller.updateAttendee);
router.put('/attendees/:attendeeId/status', requireDbPermission('education.demoday.manage'), controller.updateAttendeeStatus);
router.put('/attendees/:attendeeId/move', requireDbPermission('education.demoday.manage'), moveController.moveAttendee);
router.post('/attendees/:attendeeId/convert', requireDbPermission('education.demoday.manage'), controller.convertAttendeeToStudent);
router.delete('/attendees/:attendeeId', requireDbPermission('education.demoday.manage'), controller.deleteAttendee);

module.exports = router;
