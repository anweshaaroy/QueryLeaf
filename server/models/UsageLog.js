import mongoose from 'mongoose';

const usageLogSchema = new mongoose.Schema(
  {
    ownerKey: {
      type: String,
      required: true,
    },
    dateKey: {
      type: String,
      required: true, // YYYY-MM-DD (UTC)
    },
    questionCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    studyToolCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

usageLogSchema.index({ ownerKey: 1, dateKey: 1 }, { unique: true });
usageLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const UsageLog = mongoose.model('UsageLog', usageLogSchema);

export default UsageLog;
