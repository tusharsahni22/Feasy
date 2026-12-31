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
  getAttendanceSummary,
} from '../controllers/attendanceController.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireFeature } from '../middleware/requireFeature.js';

const router = Router();

// Public routes (desk QR landing; check-in requires member PIN)
router.get('/public/info/:slug', getTenantCheckInInfo);
router.post('/public/checkin/:slug', selfCheckIn);

// Protected routes (workspace login; writes owner/admin/staff, not readonly)
const canWriteAttendance = requireRoles(['owner', 'admin', 'staff']);
router.get('/desk-token', requireAuth, canWriteAttendance, requireFeature('qrAttendance'), getDeskToken);
// Printed gym-QR payload + GPS coordinates: owner/admin only.
router.get('/gym-qr', requireAuth, requireRoles(['owner', 'admin']), requireFeature('qrAttendance'), requireFeature('gpsCheckin'), getGymQr);
router.get('/summary', requireAuth, getAttendanceSummary);
router.put('/gym-location', requireAuth, requireRoles(['owner', 'admin']), requireFeature('gpsCheckin'), setGymLocation);
router.post('/scan', requireAuth, canWriteAttendance, scanAttendance);
router.get('/', requireAuth, getAttendance);
router.post('/manual', requireAuth, canWriteAttendance, manualAttendance);
router.post('/bulk', requireAuth, canWriteAttendance, bulkAttendance);
router.patch('/:id/checkout', requireAuth, canWriteAttendance, updateCheckOut);

export default router;
