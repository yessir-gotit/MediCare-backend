const Review = require("../models/Review");
const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

async function recalcDoctorRating(doctorId) {
  const [agg] = await Review.aggregate([
    { $match: { doctorId } },
    { $group: { _id: null, avg: { $avg: "$rating" }, total: { $sum: 1 } } },
  ]);
  await Doctor.findByIdAndUpdate(doctorId, {
    avgRating: agg ? Math.round(agg.avg * 10) / 10 : 0,
    totalReviews: agg ? agg.total : 0,
  });
}

const listForDoctor = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  const filter = { doctorId: req.params.doctorId };
  const [total, reviews] = await Promise.all([
    Review.countDocuments(filter),
    Review.find(filter)
      .populate("patientId", "name photo")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  res.status(200).json({
    success: true,
    data: reviews,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const mine = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const filter = { patientId: req.user._id };
  const [total, reviews] = await Promise.all([
    Review.countDocuments(filter),
    Review.find(filter)
      .populate("doctorId", "doctorName specialization")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  res.status(200).json({
    success: true,
    data: reviews,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const create = asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.body.appointmentId);
  if (!appt) throw new ApiError(404, "Appointment not found");
  if (appt.patientId.toString() !== req.user._id.toString())
    throw new ApiError(403, "Forbidden: insufficient role");
  if (appt.appointmentStatus !== "completed")
    throw new ApiError(400, "You can only review after a completed appointment");
  if (appt.paymentStatus !== "paid")
    throw new ApiError(400, "Appointment payment is not complete");

  const existing = await Review.findOne({ appointmentId: appt._id });
  if (existing) throw new ApiError(409, "You already reviewed this appointment");

  const review = await Review.create({
    patientId: req.user._id,
    doctorId: appt.doctorId,
    appointmentId: appt._id,
    rating: req.body.rating,
    reviewText: req.body.reviewText,
  });
  await recalcDoctorRating(appt.doctorId);
  res.status(201).json({ success: true, data: review });
});

const updateOne = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw new ApiError(404, "Review not found");
  if (review.patientId.toString() !== req.user._id.toString())
    throw new ApiError(403, "Forbidden: insufficient role");

  review.rating = req.body.rating ?? review.rating;
  review.reviewText = req.body.reviewText ?? review.reviewText;
  await review.save();
  await recalcDoctorRating(review.doctorId);
  res.status(200).json({ success: true, data: review });
});

const remove = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw new ApiError(404, "Review not found");
  if (
    req.user.role !== "admin" &&
    review.patientId.toString() !== req.user._id.toString()
  )
    throw new ApiError(403, "Forbidden: insufficient role");

  await review.deleteOne();
  await recalcDoctorRating(review.doctorId);
  res.status(200).json({ success: true, message: "Review deleted" });
});

module.exports = { listForDoctor, mine, create, updateOne, remove };
