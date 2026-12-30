import { Router } from 'express';
import { getDiscounts, createDiscount, validateDiscount, toggleDiscount } from '../controllers/discountController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

router.get('/', requireRoles(['owner', 'admin', 'accountant', 'staff']), getDiscounts);
router.post('/', requireRoles(['owner', 'admin']), createDiscount);
router.post('/validate', requireRoles(['owner', 'admin', 'accountant', 'staff']), validateDiscount);
router.patch('/:id/toggle', requireRoles(['owner', 'admin']), toggleDiscount);

export default router;
