import { Router } from 'express';
import studentRoutes from './studentRoutes.js';
import classRoutes from './classRoutes.js';
import subjectRoutes from './subjectRoutes.js';
import paymentRoutes from './paymentRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import reminderRoutes from './reminderRoutes.js';
import settingsRoutes from './settingsRoutes.js';
import authRoutes from './authRoutes.js';
import workspaceRoutes from './workspaceRoutes.js';
import userRoutes from './userRoutes.js';
import auditRoutes from './auditRoutes.js';
import attendanceRoutes from './attendanceRoutes.js';
import discountRoutes from './discountRoutes.js';
import dietRoutes from './dietRoutes.js';
import memberRoutes from './memberRoutes.js';
import publicRoutes from './publicRoutes.js';
import enquiryRoutes from './enquiryRoutes.js';
import noticeRoutes, { memberNoticeRoutes } from './noticeRoutes.js';
import superRoutes from './superRoutes.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { getTenantPlan } from '../controllers/tenantPlanController.js';
import { requireFeature } from '../middleware/requireFeature.js';

const router = Router();

router.get('/health', (req, res) =>
  res.json({ status: 'ok', service: 'feasy-api', time: new Date().toISOString() })
);

// Public Auth & Desk QR Self Check-In routes
router.use('/auth', authRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/member/notices', memberNoticeRoutes);
router.use('/member', memberRoutes);
router.use('/public', publicRoutes);

// Protected Tenant-scoped routes
router.use('/students', requireAuth, studentRoutes);
router.use('/classes', requireAuth, classRoutes);
router.use('/subjects', requireAuth, subjectRoutes);
router.use('/payments', requireAuth, paymentRoutes);
router.use('/dashboard', requireAuth, dashboardRoutes);
router.use('/reminders', requireAuth, requireFeature('reminders'), reminderRoutes);
router.use('/settings', requireAuth, settingsRoutes);
router.use('/workspaces', requireAuth, workspaceRoutes);
router.use('/users', requireAuth, userRoutes);
router.use('/audit-logs', requireAuth, requireFeature('audit'), auditRoutes);
router.use('/discounts', requireAuth, requireFeature('discounts'), discountRoutes);
router.use('/diet', requireAuth, requireFeature('diet'), dietRoutes);
router.use('/enquiries', requireAuth, requireFeature('enquiries'), enquiryRoutes);
router.use('/notices', requireAuth, requireFeature('notices'), noticeRoutes);

// Workspace admin: own SaaS plan, dates, features, payment history
router.get('/tenant/plan', requireAuth, requireRoles(['owner', 'admin']), getTenantPlan);

// Platform Super Admin (requireAuth + requireSuperAdmin inside)
router.use('/super', superRoutes);

export default router;
