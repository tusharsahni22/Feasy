import { Router } from 'express';
import {
  scanAttendance,
  getAttendance,
  manualAttendance,
  bulkAttendance,
  updateCheckOut,
  getTenantCheckInInfo,
  selfCheckIn,
  getDeskToken,
  getGymQr,
  setGymLocation,
} from '../controllers/attendanceController.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

const router = Router();

// Public routes (desk QR landing; check-in requires member PIN)
router.get('/public/info/:slug', getTenantCheckInInfo);
router.post('/public/checkin/:slug', selfCheckIn);

// Protected routes (workspace login; writes owner/admin/staff, not readonly)
const canWriteAttendance = requireRoles(['owner', 'admin', 'staff']);
router.get('/desk-token', requireAuth, canWriteAttendance, getDeskToken);
router.get('/gym-qr', requireAuth, canWriteAttendance, getGymQr);
router.put('/gym-location', requireAuth, requireRoles(['owner', 'admin']), setGymLocation);
router.post('/scan', requireAuth, canWriteAttendance, scanAttendance);
router.get('/', requireAuth, getAttendance);
router.post('/manual', requireAuth, canWriteAttendance, manualAttendance);
router.post('/bulk', requireAuth, canWriteAttendance, bulkAttendance);
router.patch('/:id/checkout', requireAuth, canWriteAttendance, updateCheckOut);

export default router;
