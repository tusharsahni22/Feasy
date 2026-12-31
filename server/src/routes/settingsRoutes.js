import { Router } from 'express';
import {
  getSettingsHandler,
  updateSettingsHandler,
} from '../controllers/settingsController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

router.route('/')
  .get(getSettingsHandler)
  .put(requireRoles(['owner', 'admin']), updateSettingsHandler);

export default router;
