import { Router } from 'express';
import {
  memberLogin, memberPinSetup, memberRememberedSession, memberLogout,
  memberMe, memberAttendance, memberPayments, memberCheckIn,
  memberChangePin, memberSupport,
} from '../controllers/memberController.js';
import { requireMember } from '../middleware/memberAuth.js';
import { requireFeature } from '../middleware/requireFeature.js';

const router = Router();
router.post('/login', memberLogin);
router.post('/pin/setup', memberPinSetup);
router.post('/session', memberRememberedSession);
router.post('/logout', memberLogout);
router.get('/me', requireMember, memberMe);
router.get('/attendance', requireMember, memberAttendance);
router.get('/payments', requireMember, memberPayments);
router.post('/checkin', requireMember, requireFeature('qrAttendance'), memberCheckIn);
router.post('/pin/change', requireMember, memberChangePin);
router.get('/support', requireMember, memberSupport);
export default router;
