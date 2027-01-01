import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import {
  getOverview,
  getPlans,
  listWorkspaces,
  createSuperWorkspace,
  getWorkspace,
  updateWorkspace,
  suspendWorkspace,
  activateWorkspace,
  recordPlanPayment,
  listAdmins,
  createAdmin,
  updateAdmin,
  resetAdminPassword,
  setAdminGatePin,
  addDomain,
  removeDomain,
  verifyDomain,
} from '../controllers/superController.js';

const router = Router();

// Platform Super Admin only. requireAuth exempts super admins from the
// blocked-workspace check so they can always reach these routes.
router.use(requireAuth, requireSuperAdmin);

router.get('/overview', getOverview);
router.get('/plans', getPlans);
router.get('/workspaces', listWorkspaces);
router.post('/workspaces', createSuperWorkspace);
router.get('/workspaces/:id', getWorkspace);
router.patch('/workspaces/:id', updateWorkspace);
router.post('/workspaces/:id/suspend', suspendWorkspace);
router.post('/workspaces/:id/activate', activateWorkspace);
router.post('/workspaces/:id/plan-payments', recordPlanPayment);
router.get('/workspaces/:id/admins', listAdmins);
router.post('/workspaces/:id/admins', createAdmin);
router.patch('/workspaces/:id/admins/:userId', updateAdmin);
router.post('/workspaces/:id/admins/:userId/reset-password', resetAdminPassword);
router.post('/workspaces/:id/admins/:userId/gate-pin', setAdminGatePin);
router.post('/workspaces/:id/domains', addDomain);
router.delete('/workspaces/:id/domains/:host', removeDomain);
router.post('/workspaces/:id/domains/:host/verify', verifyDomain);

export default router;
