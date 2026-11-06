const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const Payment = require("../models/Payment");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const env = require("../config/env");
const { getStripe } = require("../config/stripe");

async function loadOwnedUnpaidAppointment(appointmentId, userId) {
  const appt = await Appointment.findById(appointmentId);
  if (!appt) throw new ApiError(404, "Appointment not found");
  if (appt.patientId.toString() !== userId.toString())
    throw new ApiError(403, "Forbidden: insufficient role");
  if (!["pending", "accepted"].includes(appt.appointmentStatus))
    throw new ApiError(400, "Appointment is not payable");
  if (appt.paymentStatus === "paid")
    throw new ApiError(400, "Appointment is already paid");
  return appt;
}

async function markPaid(appointmentId, paymentIntentId, stripe) {
  const appt = await Appointment.findById(appointmentId);
  if (!appt) return null;

  const intent = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (intent.status !== "succeeded")
    throw new ApiError(400, "Payment has not succeeded yet");

  const doctor = await Doctor.findById(appt.doctorId);
  const expected = doctor ? Math.round(doctor.consultationFee * 100) : intent.amount;
  if (intent.amount !== expected)
    throw new ApiError(400, "Payment amount does not match consultation fee");

  await Payment.findOneAndUpdate(
    { appointmentId: appt._id },
    {
      appointmentId: appt._id,
      patientId: appt.patientId,
      doctorId: appt.doctorId,
      amount: intent.amount / 100,
      currency: intent.currency,
      transactionId: intent.id,
      paymentStatus: "succeeded",
      paymentDate: new Date(),
    },
    { upsert: true, returnDocument: "after", runValidators: true }
  );

  appt.paymentStatus = "paid";
  appt.stripePaymentIntentId = intent.id;
  await appt.save();
  return appt;
}

const createIntent = asyncHandler(async (req, res) => {
  const stripe = getStripe();
  const appt = await loadOwnedUnpaidAppointment(req.body.appointmentId, req.user._id);
  const doctor = await Doctor.findById(appt.doctorId);
  if (!doctor) throw new ApiError(404, "Doctor not found");

  const intent = await stripe.paymentIntents.create({
    amount: Math.round(doctor.consultationFee * 100),
    // Fees are shown as ৳ (BDT) in the UI, so the charge must be in BDT too.
    currency: "bdt",
    metadata: { appointmentId: appt._id.toString() },
  });

  res.status(200).json({ success: true, clientSecret: intent.client_secret });
});

const confirm = asyncHandler(async (req, res) => {
  const stripe = getStripe();
  const appt = await loadOwnedUnpaidAppointment(req.body.appointmentId, req.user._id);
  if (
    appt.stripePaymentIntentId &&
    appt.stripePaymentIntentId !== req.body.paymentIntentId
  ) {
    throw new ApiError(400, "Payment intent does not match this appointment");
  }
  const updated = await markPaid(appt._id, req.body.paymentIntentId, stripe);
  res.status(200).json({ success: true, data: updated });
});

const webhook = asyncHandler(async (req, res) => {
  const stripe = getStripe();
  const signature = req.headers["stripe-signature"];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, signature, env.stripeWebhookSecret);
  } catch {
    throw new ApiError(400, "Invalid webhook signature");
  }

  if (event.type === "payment_intent.succeeded") {
    const intent = event.data.object;
    const appointmentId = intent.metadata && intent.metadata.appointmentId;
    if (appointmentId) await markPaid(appointmentId, intent.id, stripe);
  }
  res.status(200).json({ received: true });
});

const mine = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = { patientId: req.user._id };
  const [total, items] = await Promise.all([
    Payment.countDocuments(filter),
    Payment.find(filter)
      .populate("doctorId", "doctorName specialization")
      .sort({ paymentDate: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  res.status(200).json({
    success: true,
    data: items,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const listAll = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const [total, items] = await Promise.all([
    Payment.countDocuments({}),
    Payment.find({})
      .populate("doctorId", "doctorName specialization")
      .populate("patientId", "name email")
      .sort({ paymentDate: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  res.status(200).json({
    success: true,
    data: items,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

module.exports = { createIntent, confirm, webhook, mine, listAll };
module.exports.__testables = { markPaid };
