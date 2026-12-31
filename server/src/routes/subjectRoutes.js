import { Router } from 'express';
import {
  listSubjects,
  createSubject,
  updateSubject,
  deleteSubject,
} from '../controllers/subjectController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

// Fee add-ons: writes owner/admin only.
const ownerAdmin = requireRoles(['owner', 'admin']);
router.route('/').get(listSubjects).post(ownerAdmin, createSubject);
router.route('/:id').put(ownerAdmin, updateSubject).delete(ownerAdmin, deleteSubject);

export default router;
