import { Router } from 'express';
import {
  listStudents,
  getStudent,
  createStudent,
  updateStudent,
  deleteStudent,
} from '../controllers/studentController.js';
import { getStudentPayments } from '../controllers/paymentController.js';
import { staffSetMemberPin } from '../controllers/memberController.js';

const router = Router();

router.route('/').get(listStudents).post(createStudent);
router.route('/:id').get(getStudent).put(updateStudent).delete(deleteStudent);
router.get('/:id/payments', getStudentPayments);
router.put('/:id/member-pin', staffSetMemberPin);

export default router;
