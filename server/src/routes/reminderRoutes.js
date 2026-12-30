import { Router } from 'express';
import { sendReminders, listReminders } from '../controllers/reminderController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

router.get('/', listReminders);
router.post('/send', requireRoles(['owner', 'admin', 'staff']), sendReminders);

export default router;
