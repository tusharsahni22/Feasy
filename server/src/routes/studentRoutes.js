import { Router } from 'express';
import {
  listStudents,
  getStudent,
  getStudentHistory,
  createStudent,
  updateStudent,
  deleteStudent,
} from '../controllers/studentController.js';
import { getStudentPayments } from '../controllers/paymentController.js';
import { staffSetMemberPin } from '../controllers/memberController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

// Reads: any staff role (incl. readonly). Writes: owner/admin/staff.
// Delete + member PIN reset: owner/admin only.
router.route('/')
  .get(listStudents)
  .post(requireRoles(['owner', 'admin', 'staff']), createStudent);
router.route('/:id')
  .get(getStudent)
  .put(requireRoles(['owner', 'admin', 'staff']), updateStudent)
  .delete(requireRoles(['owner', 'admin']), deleteStudent);
router.get('/:id/history', requireRoles(['owner', 'admin', 'accountant', 'staff']), getStudentHistory);
router.get('/:id/payments', requireRoles(['owner', 'admin', 'accountant', 'staff']), getStudentPayments);
router.put('/:id/member-pin', requireRoles(['owner', 'admin']), staffSetMemberPin);

export default router;
