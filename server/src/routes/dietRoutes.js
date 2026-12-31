import { Router } from 'express';
import { updateStudentDiet, bulkUploadDiet, sendDietPlan, bulkSendDiet } from '../controllers/dietController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

const canWrite = requireRoles(['owner', 'admin', 'staff']);
router.put('/student/:id', canWrite, updateStudentDiet);
router.post('/bulk-upload', canWrite, bulkUploadDiet);
router.post('/send/:id', canWrite, sendDietPlan);
router.post('/bulk-send', canWrite, bulkSendDiet);

export default router;
