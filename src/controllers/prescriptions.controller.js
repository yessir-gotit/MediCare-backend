const Prescription = require("../models/Prescription");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const ApiError = require("../utils/ApiError");
const prescriptionPdf = require("../utils/prescriptionPdf");
const asyncHandler = require("../utils/asyncHandler");

async function doctorIdForUser(userId) {
  const doctor = await Doctor.findOne({ userId });
  return doctor ? doctor._id : null;
}

async function loadPrescriptionAndAuthorize(id, user) {
  const rx = await Prescription.findById(id);
  if (!rx) throw new ApiError(404, "Prescription not found");
  if (user.role === "admin") return rx;
  if (user.role === "doctor") {
    const did = await doctorIdForUser(user._id);
    if (!did || rx.doctorId.toString() !== did.toString())
      throw new ApiError(403, "Forbidden: insufficient role");
    return rx;
  }
  if (rx.patientId.toString() !== user._id.toString())
    throw new ApiError(403, "Forbidden: insufficient role");
  return rx;
}

const create = asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.body.appointmentId);
  if (!appt) throw new ApiError(404, "Appointment not found");

  const did = await doctorIdForUser(req.user._id);
  if (!did || appt.doctorId.toString() !== did.toString())
    throw new ApiError(403, "Forbidden: not your appointment");
  if (!["accepted", "completed"].includes(appt.appointmentStatus))
    throw new ApiError(400, "Appointment must be accepted or completed");

  const existing = await Prescription.findOne({ appointmentId: appt._id });
  if (existing) throw new ApiError(409, "Prescription already exists for this appointment");

  const rx = await Prescription.create({
    doctorId: did,
    patientId: appt.patientId,
    appointmentId: appt._id,
    diagnosis: req.body.diagnosis,
    medications: req.body.medications,
    notes: req.body.notes,
  });
  res.status(201).json({ success: true, data: rx });
});

const updateOne = asyncHandler(async (req, res) => {
  const rx = await loadPrescriptionAndAuthorize(req.params.id, req.user);
  if (req.user.role !== "admin") {
    const did = await doctorIdForUser(req.user._id);
    if (req.user.role !== "doctor" || !did || rx.doctorId.toString() !== did.toString())
      throw new ApiError(403, "Forbidden: insufficient role");
  }
  if (req.body.diagnosis !== undefined) rx.diagnosis = req.body.diagnosis;
  if (req.body.medications !== undefined) rx.medications = req.body.medications;
  if (req.body.notes !== undefined) rx.notes = req.body.notes;
  await rx.save();
  res.status(200).json({ success: true, data: rx });
});

const forAppointment = asyncHandler(async (req, res) => {
  const rx = await Prescription.findOne({ appointmentId: req.params.appointmentId });
  if (!rx) throw new ApiError(404, "Prescription not found");

  if (req.user.role === "patient") {
    if (rx.patientId.toString() !== req.user._id.toString())
      throw new ApiError(403, "Forbidden: insufficient role");
  } else if (req.user.role === "doctor") {
    const did = await doctorIdForUser(req.user._id);
    if (!did || rx.doctorId.toString() !== did.toString())
      throw new ApiError(403, "Forbidden: insufficient role");
  }
  res.status(200).json({ success: true, data: rx });
});

const mine = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const filter = {};
  if (req.user.role === "patient") {
    filter.patientId = req.user._id;
  } else if (req.user.role === "doctor") {
    const did = await doctorIdForUser(req.user._id);
    if (!did)
      return res.status(200).json({ success: true, data: [], pagination: { page, limit, total: 0, pages: 0 } });
    filter.doctorId = did;
  } else {
    throw new ApiError(403, "Use GET /prescriptions for admin listing");
  }
  const [total, items] = await Promise.all([
    Prescription.countDocuments(filter),
    Prescription.find(filter)
      .populate("patientId", "name email")
      .populate("doctorId", "doctorName specialization")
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

const downloadPdf = asyncHandler(async (req, res) => {
  const rx = await Prescription.findOne({ _id: req.params.id, patientId: req.user._id })
    .populate("appointmentId", "appointmentDate")
    .populate("doctorId", "doctorName specialization hospitalName");
  // Same answer for "does not exist" and "not yours" so IDs cannot be probed.
  if (!rx) throw new ApiError(404, "Prescription not found");
  if (!rx.appointmentId || !rx.doctorId)
    throw new ApiError(409, "This prescription is missing visit details.");

  // Legacy rows may store a date the calendar does not have (e.g. 2027-02-30).
  // Only print a visit date that round-trips exactly as the stored string.
  const visitDate = rx.appointmentId.appointmentDate;
  const parsed = new Date(`${visitDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== visitDate)
    throw new ApiError(409, "This prescription is missing visit details.");

  const pdf = await prescriptionPdf.renderPrescriptionPdf({
    reference: rx._id.toString(),
    patientName: req.user.name,
    doctorName: rx.doctorId.doctorName,
    specialization: rx.doctorId.specialization,
    hospitalName: rx.doctorId.hospitalName,
    visitDate,
    issuedOn: rx.createdAt,
    diagnosis: rx.diagnosis,
    medications: rx.medications,
    notes: rx.notes,
  });

  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="prescription-${rx._id.toString()}.pdf"`,
    "Cache-Control": "private, no-store",
  });
  res.status(200).send(pdf);
});

module.exports = { create, updateOne, forAppointment, mine, downloadPdf };
