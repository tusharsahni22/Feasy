import { Router } from 'express';
import {
  getSummary,
  getCharts,
  getExpiring,
  getDues,
} from '../controllers/dashboardController.js';
import { requireRoles } from '../middleware/auth.js';
import { requireFeature } from '../middleware/requireFeature.js';

const router = Router();

// Financial dashboards/dues: readonly excluded. Expiring list stays
// readable by all staff (fees stripped for readonly in the DTO).
const canReadFinancials = requireRoles(['owner', 'admin', 'accountant', 'staff']);
router.get('/summary', canReadFinancials, getSummary);
// Reports screen data. Summary/dues/expiring stay core dashboard.
router.get('/charts', canReadFinancials, requireFeature('reports'), getCharts);
router.get('/dues', canReadFinancials, getDues);
router.get('/expiring', getExpiring);

export default router;
