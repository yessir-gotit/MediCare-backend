const mongoose = require("mongoose");

const ACTIVE_STATUSES = ["pending", "accepted"];

const appointmentSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      index: true,
    },
    appointmentDate: { type: String, required: true, index: true },
    appointmentTime: { type: String, required: true },
    symptoms: { type: String, trim: true },
    appointmentStatus: {
      type: String,
      enum: ["pending", "accepted", "rejected", "completed", "cancelled"],
      default: "pending",
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "refunded", "failed"],
      default: "unpaid",
      index: true,
    },
    stripePaymentIntentId: { type: String, index: true },
    prescriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "Prescription" },
  },
  { timestamps: true }
);

// Prevent double-booking of the same active doctor slot at the DB level.
appointmentSchema.index(
  { doctorId: 1, appointmentDate: 1, appointmentTime: 1 },
  {
    unique: true,
    partialFilterExpression: { appointmentStatus: { $in: ACTIVE_STATUSES } },
  }
);

module.exports = mongoose.model("Appointment", appointmentSchema);
