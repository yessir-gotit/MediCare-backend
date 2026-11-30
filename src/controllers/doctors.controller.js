const Doctor = require("../models/Doctor");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function buildSort(sortBy, order) {
  const dir = order === "asc" ? 1 : -1;
  if (sortBy === "fee") return { consultationFee: dir };
  if (sortBy === "experience") return { experience: dir };
  if (sortBy === "rating") return { avgRating: dir, totalReviews: dir };
  return { createdAt: -1 };
}

// A public or patient-facing doctor payload: credentials stay admin/owner only.
const PUBLIC_OMIT = "-licenseNumber -licenseDocumentUrl -verificationNote -verifiedBy -verifiedAt";

function canSeeCredentials(user, doctor) {
  if (!user) return false;
  if (user.role === "admin") return true;
  return user.role === "doctor" && doctor.userId.toString() === user._id.toString();
}

// Returns a plain object with the admin-only fields removed unless allowed.
function forViewer(doctor, user) {
  const obj = typeof doctor.toObject === "function" ? doctor.toObject() : { ...doctor };
  if (canSeeCredentials(user, doctor)) return obj;
  for (const key of ["licenseNumber", "licenseDocumentUrl", "verificationNote", "verifiedBy", "verifiedAt"]) {
    delete obj[key];
  }
  return obj;
}

const list = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
  const filter = { verificationStatus: "verified" };
  // Admin verification queue lists pending/rejected profiles too.
  if (req.query.verificationStatus) {
    if (!req.user || req.user.role !== "admin")
      throw new ApiError(403, "Forbidden: insufficient role");
    filter.verificationStatus = req.query.verificationStatus;
  }

  if (req.query.specialization) filter.specialization = req.query.specialization;
  // Partial match on both fields; MongoDB's $text index is whole-word only and cannot sit in $or.
  // shortcut: unanchored regex scans the collection, fine at demo scale; add a $text rank pass if it grows.
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), "i");
    filter.$or = [{ doctorName: rx }, { specialization: rx }];
  }

  const isAdmin = !!req.user && req.user.role === "admin";
  const query = Doctor.find(filter)
    .sort(buildSort(req.query.sortBy, req.query.order))
    .skip((page - 1) * limit)
    .limit(limit);
  // The admin queue is the one list that needs the credential columns.
  if (!isAdmin) query.select(PUBLIC_OMIT);

  const [total, doctors] = await Promise.all([Doctor.countDocuments(filter), query]);

  res.status(200).json({
    success: true,
    data: doctors,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const featured = asyncHandler(async (req, res) => {
  const limit = Math.min(12, Math.max(1, Number(req.query.limit) || 6));
  const doctors = await Doctor.find({ verificationStatus: "verified" })
    .sort({ avgRating: -1, totalReviews: -1, experience: -1 })
    .limit(limit)
    .select(PUBLIC_OMIT);
  res.status(200).json({ success: true, data: doctors });
});

// Own profile regardless of verification status; the dashboard needs it before approval.
const me = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ userId: req.user._id });
  if (!doctor) throw new ApiError(404, "Doctor profile not found");
  res.status(200).json({ success: true, data: doctor });
});

const getOne = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) throw new ApiError(404, "Doctor not found");
  const isOwner =
    req.user && req.user.role === "doctor" && doctor.userId.toString() === req.user._id.toString();
  const isAdmin = req.user && req.user.role === "admin";
  if (doctor.verificationStatus !== "verified" && !isOwner && !isAdmin)
    throw new ApiError(404, "Doctor not found");
  res.status(200).json({ success: true, data: forViewer(doctor, req.user) });
});

const create = asyncHandler(async (req, res) => {
  const existing = await Doctor.findOne({ userId: req.user._id });
  if (existing) throw new ApiError(409, "Doctor profile already exists");
  const doctor = await Doctor.create({
    ...req.body,
    userId: req.user._id,
    doctorName: req.body.doctorName || req.user.name,
    email: req.user.email,
    verificationStatus: "pending",
  });
  res.status(201).json({ success: true, data: doctor });
});

const updateMe = asyncHandler(async (req, res) => {
  const allowed = [
    "doctorName",
    "specialization",
    "qualifications",
    "experience",
    "consultationFee",
    "hospitalName",
    "profileImage",
    "availableDays",
    "availableSlots",
    "licenseNumber",
    "licenseDocumentUrl",
  ];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }
  // Fixing rejected credentials puts the profile back in the admin queue.
  const current = await Doctor.findOne({ userId: req.user._id }).select(
    "verificationStatus licenseNumber licenseDocumentUrl"
  );
  const credentialsChanged =
    (updates.licenseNumber !== undefined &&
      updates.licenseNumber !== current?.licenseNumber) ||
    (updates.licenseDocumentUrl !== undefined &&
      updates.licenseDocumentUrl !== current?.licenseDocumentUrl);
  if (credentialsChanged && current?.verificationStatus === "rejected") {
    updates.verificationStatus = "pending";
    updates.verificationNote = null;
    updates.verifiedBy = null;
    updates.verifiedAt = null;
  }
  const doctor = await Doctor.findOneAndUpdate(
    { userId: req.user._id },
    updates,
    { returnDocument: "after", runValidators: true }
  );
  if (!doctor) throw new ApiError(404, "Doctor profile not found");
  res.status(200).json({ success: true, data: doctor });
});

async function setVerification(id, status, adminId, note) {
  const doctor = await Doctor.findByIdAndUpdate(
    id,
    {
      verificationStatus: status,
      verificationNote: note || undefined,
      verifiedBy: adminId,
      verifiedAt: new Date(),
    },
    { returnDocument: "after", runValidators: true }
  );
  if (!doctor) throw new ApiError(404, "Doctor not found");
  return doctor;
}

const verify = asyncHandler(async (req, res) => {
  const doctor = await setVerification(req.params.id, "verified", req.user._id, req.body.note);
  res.status(200).json({ success: true, data: doctor });
});

const reject = asyncHandler(async (req, res) => {
  const doctor = await setVerification(req.params.id, "rejected", req.user._id, req.body.note);
  res.status(200).json({ success: true, data: doctor });
});

const cancelVerification = asyncHandler(async (req, res) => {
  const doctor = await setVerification(req.params.id, "pending", req.user._id, req.body.note);
  res.status(200).json({ success: true, data: doctor });
});

const remove = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) throw new ApiError(404, "Doctor not found");
  const isOwner =
    req.user.role === "doctor" && doctor.userId.toString() === req.user._id.toString();
  if (req.user.role !== "admin" && !isOwner)
    throw new ApiError(403, "Forbidden: insufficient role");
  await doctor.deleteOne();
  res.status(200).json({ success: true, message: "Doctor profile deleted" });
});

module.exports = {
  escapeRegex,
  list,
  featured,
  me,
  getOne,
  create,
  updateMe,
  verify,
  reject,
  cancelVerification,
  remove,
};
