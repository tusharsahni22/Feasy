import mongoose from 'mongoose';

/** A public trial/enquiry lead submitted from a workspace landing page. */
const enquirySchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    mobile: { type: String, required: true, trim: true }, // normalised 10-digit IN mobile
    goal: { type: String, trim: true, default: '', maxlength: 80 },
    date: { type: String, required: true }, // 'YYYY-MM-DD' (IST)
    time: { type: String, required: true, trim: true, maxlength: 20 },
    message: { type: String, trim: true, default: '', maxlength: 1000 },
    status: {
      type: String,
      enum: ['new', 'contacted', 'converted', 'closed'],
      default: 'new',
      index: true,
    },
    source: { type: String, trim: true, default: 'landing' },
  },
  { timestamps: true }
);

enquirySchema.index({ tenantId: 1, createdAt: -1 });

export default mongoose.model('Enquiry', enquirySchema);
