const mongoose = require("mongoose");

const doctorSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    doctorName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    specialization: { type: String, required: true, trim: true, index: true },
    qualifications: { type: String, required: true, trim: true },
    experience: { type: Number, required: true, min: 0, index: true },
    consultationFee: { type: Number, required: true, min: 0, index: true },
    hospitalName: { type: String, required: true, trim: true },
    profileImage: { type: String },
    availableDays: { type: [String], required: true, default: [] },
    availableSlots: { type: [String], required: true, default: [] },
    // Credentials the admin reviews. Never sent to public or patient payloads.
    licenseNumber: { type: String, trim: true },
    licenseDocumentUrl: { type: String, trim: true },
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
      index: true,
    },
    // Why the last decision was made, so a rejected doctor can fix and resubmit.
    verificationNote: { type: String, trim: true, maxlength: 500 },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedAt: { type: Date },
    avgRating: { type: Number, default: 0, min: 0, max: 5 },
    totalReviews: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Doctor", doctorSchema);
