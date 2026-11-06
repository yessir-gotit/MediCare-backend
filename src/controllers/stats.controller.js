const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const Review = require("../models/Review");
const Payment = require("../models/Payment");
const asyncHandler = require("../utils/asyncHandler");

const publicStats = asyncHandler(async (req, res) => {
  const [totalDoctors, totalPatients, totalAppointments, totalReviews] = await Promise.all([
    Doctor.countDocuments({ verificationStatus: "verified" }),
    User.countDocuments({ role: "patient" }),
    Appointment.countDocuments({}),
    Review.countDocuments({}),
  ]);
  res.status(200).json({
    success: true,
    data: { totalDoctors, totalPatients, totalAppointments, totalReviews },
  });
});

const adminStats = asyncHandler(async (req, res) => {
  const [
    totalUsers,
    totalPatients,
    totalDoctors,
    verifiedDoctors,
    pendingDoctors,
    totalAppointments,
    pendingAppointments,
    acceptedAppointments,
    completedAppointments,
    rejectedAppointments,
    cancelledAppointments,
    totalReviews,
    revenueAgg,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ role: "patient" }),
    Doctor.countDocuments({}),
    Doctor.countDocuments({ verificationStatus: "verified" }),
    Doctor.countDocuments({ verificationStatus: "pending" }),
    Appointment.countDocuments({}),
    Appointment.countDocuments({ appointmentStatus: "pending" }),
    Appointment.countDocuments({ appointmentStatus: "accepted" }),
    Appointment.countDocuments({ appointmentStatus: "completed" }),
    Appointment.countDocuments({ appointmentStatus: "rejected" }),
    Appointment.countDocuments({ appointmentStatus: "cancelled" }),
    Review.countDocuments({}),
    Payment.aggregate([{ $group: { _id: null, total: { $sum: "$amount" } } }]),
  ]);

  const doctorPerformance = await Doctor.find({ verificationStatus: "verified" })
    .select("doctorName specialization avgRating totalReviews consultationFee experience")
    .sort({ avgRating: -1, totalReviews: -1 })
    .limit(20);

  res.status(200).json({
    success: true,
    data: {
      totalUsers,
      totalPatients,
      totalDoctors,
      verifiedDoctors,
      pendingDoctors,
      totalAppointments,
      pendingAppointments,
      acceptedAppointments,
      completedAppointments,
      rejectedAppointments,
      cancelledAppointments,
      totalReviews,
      totalRevenue: revenueAgg[0] ? revenueAgg[0].total : 0,
      doctorPerformance,
    },
  });
});

module.exports = { publicStats, adminStats };
