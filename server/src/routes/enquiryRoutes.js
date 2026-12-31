import { Router } from 'express';
import { listEnquiries, createStaffEnquiry, updateEnquiryStatus } from '../controllers/enquiryController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

// Leads contain personal data: owner/admin/staff only (not readonly/accountant).
const canManageEnquiries = requireRoles(['owner', 'admin', 'staff']);
router.get('/', canManageEnquiries, listEnquiries);
router.post('/', canManageEnquiries, createStaffEnquiry);
router.patch('/:id', canManageEnquiries, updateEnquiryStatus);

export default router;
