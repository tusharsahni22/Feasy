import { Router } from 'express';
import { listEnquiries } from '../controllers/enquiryController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

// Leads contain personal data: owner/admin/staff only (not readonly/accountant).
router.get('/', requireRoles(['owner', 'admin', 'staff']), listEnquiries);

export default router;
