import { Router } from 'express';
import {
  listClasses,
  createClass,
  updateClass,
  deleteClass,
} from '../controllers/classController.js';
import { requireRoles } from '../middleware/auth.js';

const router = Router();

// Fee plans: writes owner/admin only.
const ownerAdmin = requireRoles(['owner', 'admin']);
router.route('/').get(listClasses).post(ownerAdmin, createClass);
router.route('/:id').put(ownerAdmin, updateClass).delete(ownerAdmin, deleteClass);

export default router;
