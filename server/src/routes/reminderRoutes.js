import { Router } from 'express';
import { sendReminders, listReminders } from '../controllers/reminderController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

router.get('/', requireRoles(['owner', 'admin', 'accountant', 'staff']), listReminders);
router.post('/send', requireRoles(['owner', 'admin', 'staff']), sendReminders);

export default router;
