import { Router } from 'express';
import {
  listNotices,
  createNotice,
  deleteNotice,
  listMemberNotices,
} from '../controllers/noticeController.js';
import { requireRoles } from '../middleware/auth.js';
import { requireMember } from '../middleware/memberAuth.js';
import { requireFeature } from '../middleware/requireFeature.js';

// Staff notices, mounted at /api/notices behind requireAuth (routes/index.js).
// Reads: any staff role (incl. readonly/accountant).
// Writes: owner/admin/staff — readonly (and accountant) cannot create/delete,
// matching the student/diet/attendance write pattern.
const router = Router();
const canWrite = requireRoles(['owner', 'admin', 'staff']);

router.get('/', listNotices);
router.post('/', canWrite, createNotice);
router.delete('/:id', canWrite, deleteNotice);

export default router;

// Member notices, mounted at /api/member/notices (routes/index.js) with the
// existing member auth, so memberController/memberRoutes stay untouched.
export const memberNoticeRoutes = Router();
memberNoticeRoutes.get('/', requireMember, requireFeature('notices'), listMemberNotices);
