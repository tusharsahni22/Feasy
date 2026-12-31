import { Router } from 'express';
import {
  listPayments,
  createPayment,
  deletePayment,
} from '../controllers/paymentController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

// Recording fees: owner/admin/accountant/staff. Deleting fee records:
// owner/admin/accountant. Readonly cannot write.
const canReadFinancials = requireRoles(['owner', 'admin', 'accountant', 'staff']);
router.route('/')
  .get(canReadFinancials, listPayments)
  .post(requireRoles(['owner', 'admin', 'accountant', 'staff']), createPayment);
router.delete('/:id', requireRoles(['owner', 'admin', 'accountant']), deletePayment);

export default router;
