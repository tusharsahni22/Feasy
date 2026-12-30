import { Router } from 'express';
import {
  listTeamMembers,
  addTeamMember,
  updateTeamMember,
  deleteTeamMember,
} from '../controllers/userController.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, listTeamMembers);
router.post('/', requireAuth, requireRoles(['owner', 'admin']), addTeamMember);
router.put('/:id', requireAuth, requireRoles(['owner', 'admin']), updateTeamMember);
router.delete('/:id', requireAuth, requireRoles(['owner', 'admin']), deleteTeamMember);

export default router;

