const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dayNameOf(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dateStr) return null;
  return DAY_NAMES[d.getUTCDay()];
}

async function loadVerifiedDoctor(doctorId) {
  const doctor = await Doctor.findById(doctorId);
  if (!doctor || doctor.verificationStatus !== "verified")
    throw new ApiError(404, "Doctor not found or not verified");
  return doctor;
}

function assertSlotFree(doctor, dateStr, time, today = new Date().toISOString().slice(0, 10)) {
  const day = dayNameOf(dateStr);
  if (!day) throw new ApiError(400, "Invalid appointmentDate, use YYYY-MM-DD");
  // Date-level contract: today is still bookable, earlier UTC dates are not.
  if (dateStr < today) throw new ApiError(400, "appointmentDate cannot be in the past");
  if (!doctor.availableDays.includes(day))
    throw new ApiError(400, `Doctor is not available on ${day}`);
  if (!doctor.availableSlots.includes(time))
    throw new ApiError(400, "Requested time slot is not offered by this doctor");
}

async function assertNoClash(doctorId, dateStr, time, excludeId) {
  const clash = await Appointment.findOne({
    doctorId,
    appointmentDate: dateStr,
    appointmentTime: time,
    appointmentStatus: { $in: ["pending", "accepted"] },
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  });
  if (clash) throw new ApiError(409, "This slot is already booked");
}

async function doctorIdForUser(userId) {
  const doctor = await Doctor.findOne({ userId });
  return doctor ? doctor._id : null;
}

function isParticipant(appt, user) {
  if (user.role === "admin") return true;
  // patientId may be populated, so compare the id either way.
  if (user.role === "patient") return String(appt.patientId?._id ?? appt.patientId) === user._id.toString();
  return false; // doctor check is async (needs lookup), handled in controller
}

const create = asyncHandler(async (req, res) => {
  const doctor = await loadVerifiedDoctor(req.body.doctorId);
  assertSlotFree(doctor, req.body.appointmentDate, req.body.appointmentTime);
  await assertNoClash(doctor._id, req.body.appointmentDate, req.body.appointmentTime);

  try {
    const appt = await Appointment.create({
      patientId: req.user._id,
      doctorId: doctor._id,
      appointmentDate: req.body.appointmentDate,
      appointmentTime: req.body.appointmentTime,
      symptoms: req.body.symptoms,
      appointmentStatus: "pending",
      paymentStatus: "unpaid",
    });
    res.status(201).json({ success: true, data: appt });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "This slot is already booked");
    throw err;
  }
});

const mine = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = {};
  if (req.user.role === "patient") {
    filter.patientId = req.user._id;
  } else if (req.user.role === "doctor") {
    const did = await doctorIdForUser(req.user._id);
    if (!did) return res.status(200).json({ success: true, data: [], pagination: { page, limit, total: 0, pages: 0 } });
    filter.doctorId = did;
  } else {
    throw new ApiError(403, "Use GET /appointments for admin listing");
  }
  if (req.query.status) filter.appointmentStatus = req.query.status;

  const [total, items] = await Promise.all([
    Appointment.countDocuments(filter),
    Appointment.find(filter)
      .populate("doctorId", "doctorName specialization consultationFee hospitalName")
      .populate("patientId", "name email phone")
      .sort({ appointmentDate: 1, appointmentTime: 1 })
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
  const filter = {};
  if (req.query.status) filter.appointmentStatus = req.query.status;
  if (req.query.doctorId) filter.doctorId = req.query.doctorId;
  if (req.query.date) filter.appointmentDate = req.query.date;

  const [total, items] = await Promise.all([
    Appointment.countDocuments(filter),
    Appointment.find(filter)
      .populate("doctorId", "doctorName specialization consultationFee hospitalName")
      .populate("patientId", "name email phone")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  res.status(200).json({
    success: true,
    data: items,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const getOne = asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.params.id)
    .populate("doctorId", "doctorName specialization consultationFee hospitalName")
    .populate("patientId", "name email phone");
  if (!appt) throw new ApiError(404, "Appointment not found");
  if (req.user.role === "doctor") {
    const did = await doctorIdForUser(req.user._id);
    if (!did || appt.doctorId._id.toString() !== did.toString())
      throw new ApiError(403, "Forbidden: insufficient role");
  } else if (!isParticipant(appt, req.user)) {
    throw new ApiError(403, "Forbidden: insufficient role");
  }
  res.status(200).json({ success: true, data: appt });
});

async function loadOwnedByDoctor(id, user) {
  const appt = await Appointment.findById(id);
  if (!appt) throw new ApiError(404, "Appointment not found");
  const did = await doctorIdForUser(user._id);
  if (!did || appt.doctorId.toString() !== did.toString())
    throw new ApiError(403, "Forbidden: not your appointment");
  return appt;
}

const accept = asyncHandler(async (req, res) => {
  const appt = await loadOwnedByDoctor(req.params.id, req.user);
  if (appt.appointmentStatus !== "pending")
    throw new ApiError(400, "Only pending appointments can be accepted");
  appt.appointmentStatus = "accepted";
  await appt.save();
  res.status(200).json({ success: true, data: appt });
});

const reject = asyncHandler(async (req, res) => {
  const appt = await loadOwnedByDoctor(req.params.id, req.user);
  if (!["pending", "accepted"].includes(appt.appointmentStatus))
    throw new ApiError(400, "Only pending or accepted appointments can be rejected");
  appt.appointmentStatus = "rejected";
  await appt.save();
  res.status(200).json({ success: true, data: appt });
});

const complete = asyncHandler(async (req, res) => {
  const appt = await loadOwnedByDoctor(req.params.id, req.user);
  if (appt.appointmentStatus !== "accepted")
    throw new ApiError(400, "Only accepted appointments can be completed");
  appt.appointmentStatus = "completed";
  await appt.save();
  res.status(200).json({ success: true, data: appt });
});

const reschedule = asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.params.id);
  if (!appt) throw new ApiError(404, "Appointment not found");
  if (appt.patientId.toString() !== req.user._id.toString())
    throw new ApiError(403, "Forbidden: insufficient role");
  if (!["pending", "accepted"].includes(appt.appointmentStatus))
    throw new ApiError(400, "Only pending or accepted appointments can be rescheduled");

  const doctor = await loadVerifiedDoctor(appt.doctorId);
  assertSlotFree(doctor, req.body.appointmentDate, req.body.appointmentTime);
  await assertNoClash(doctor._id, req.body.appointmentDate, req.body.appointmentTime, appt._id);

  appt.appointmentDate = req.body.appointmentDate;
  appt.appointmentTime = req.body.appointmentTime;
  try {
    await appt.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "This slot is already booked");
    throw err;
  }
  res.status(200).json({ success: true, data: appt });
});

const cancel = asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.params.id);
  if (!appt) throw new ApiError(404, "Appointment not found");

  const isOwnerPatient =
    req.user.role === "patient" && appt.patientId.toString() === req.user._id.toString();
  let isOwnerDoctor = false;
  if (req.user.role === "doctor") {
    const did = await doctorIdForUser(req.user._id);
    isOwnerDoctor = !!did && appt.doctorId.toString() === did.toString();
  }
  if (req.user.role !== "admin" && !isOwnerPatient && !isOwnerDoctor)
    throw new ApiError(403, "Forbidden: insufficient role");
  if (["completed", "cancelled"].includes(appt.appointmentStatus))
    throw new ApiError(400, "Appointment is already closed");

  appt.appointmentStatus = "cancelled";
  await appt.save();
  res.status(200).json({ success: true, data: appt });
});

module.exports = { create, mine, listAll, getOne, accept, reject, complete, reschedule, cancel, assertSlotFree };
