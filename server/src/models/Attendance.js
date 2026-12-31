import mongoose from 'mongoose';

/**
 * Attendance record for a student/member.
 * Supports barcode/QR scans as well as manual check-in / check-out.
 */
const attendanceSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      index: true,
    },
    date: {
      type: String, // 'YYYY-MM-DD' for fast daily aggregation
      required: true,
      index: true,
    },
    checkIn: {
      type: Date,
      default: Date.now,
    },
    checkOut: {
      type: Date,
    },
    durationMinutes: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['present', 'absent', 'late', 'half_day'],
      default: 'present',
    },
    method: {
      type: String,
      enum: ['barcode', 'qr', 'manual', 'bulk'],
      default: 'barcode',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

// One attendance row per student per (IST) day; second visits re-open the
// same row. Verified no duplicates in dev DB before adding the unique index.
attendanceSchema.index({ tenantId: 1, date: 1 });
attendanceSchema.index({ tenantId: 1, studentId: 1, date: 1 });
attendanceSchema.index(
  { tenantId: 1, studentId: 1, date: 1 },
  { name: 'tenant_student_date_unique', unique: true }
);

export default mongoose.model('Attendance', attendanceSchema);

