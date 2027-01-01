import { Router } from 'express';
import {
  listTeamMembers,
  addTeamMember,
  updateTeamMember,
  deleteTeamMember,
  deactivateTeamMember,
  activateTeamMember,
  resetTeamMemberPassword,
} from '../controllers/userController.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { myGatePass, setMyGatePin, setStaffGatePin, toggleStaffGate, myGateUnlock } from '../controllers/gateController.js';

const router = Router();

router.get('/me/gate-pass', requireAuth, myGatePass);
router.post('/me/gate-pin', requireAuth, setMyGatePin);
router.post('/me/gate-unlock', requireAuth, myGateUnlock);
router.post('/:id/gate-pin', requireAuth, requireRoles(['owner', 'admin']), setStaffGatePin);
router.post('/:id/gate-toggle', requireAuth, requireRoles(['owner', 'admin']), toggleStaffGate);
// Team list contains staff emails/phones: owner/admin only.
router.get('/', requireAuth, requireRoles(['owner', 'admin']), listTeamMembers);
router.post('/', requireAuth, requireRoles(['owner', 'admin']), addTeamMember);
router.put('/:id', requireAuth, requireRoles(['owner', 'admin']), updateTeamMember);
router.patch('/:id', requireAuth, requireRoles(['owner', 'admin']), updateTeamMember);
router.post('/:id/deactivate', requireAuth, requireRoles(['owner', 'admin']), deactivateTeamMember);
router.post('/:id/activate', requireAuth, requireRoles(['owner', 'admin']), activateTeamMember);
router.post('/:id/reset-password', requireAuth, requireRoles(['owner', 'admin']), resetTeamMemberPassword);
router.delete('/:id', requireAuth, requireRoles(['owner', 'admin']), deleteTeamMember);

export default router;

