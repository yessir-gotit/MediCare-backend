// Seeds demo content: verified doctors, a demo patient, and reviews.
// Usage: npm run seed:demo
// Safe to re-run: uses upserts keyed on email / fixed transaction ids.
const bcrypt = require("bcryptjs");
const env = require("../config/env");
const connectDB = require("../config/db");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const Review = require("../models/Review");

const DEMO_DOCTORS = [
  {
    name: "Dr. Ayesha Rahman",
    email: "ayesha.rahman@medicare.demo",
    specialization: "Cardiology",
    qualifications: "MBBS, MD (Cardiology)",
    experience: 12,
    consultationFee: 800,
    hospitalName: "City Heart Hospital",
    availableDays: ["Sat", "Sun", "Mon", "Wed"],
    availableSlots: ["10:00 AM", "11:00 AM", "05:00 PM", "06:00 PM"],
  },
  {
    name: "Dr. Tanvir Ahmed",
    email: "tanvir.ahmed@medicare.demo",
    specialization: "Neurology",
    qualifications: "MBBS, MS (Neurology)",
    experience: 9,
    consultationFee: 700,
    hospitalName: "Neuro Care Center",
    availableDays: ["Sun", "Tue", "Thu"],
    availableSlots: ["09:00 AM", "10:00 AM", "04:00 PM"],
  },
  {
    name: "Dr. Nusrat Jahan",
    email: "nusrat.jahan@medicare.demo",
    specialization: "Pediatrics",
    qualifications: "MBBS, DCH (Pediatrics)",
    experience: 7,
    consultationFee: 500,
    hospitalName: "City Heart Hospital",
    availableDays: ["Sat", "Mon", "Wed", "Thu"],
    availableSlots: ["10:00 AM", "12:00 PM", "06:00 PM"],
  },
  {
    name: "Dr. Kamal Hossain",
    email: "kamal.hossain@medicare.demo",
    specialization: "Orthopedics",
    qualifications: "MBBS, MS (Ortho)",
    experience: 15,
    consultationFee: 900,
    hospitalName: "Ortho Plus Clinic",
    availableDays: ["Sun", "Tue", "Wed"],
    availableSlots: ["11:00 AM", "12:00 PM", "05:00 PM"],
  },
  {
    name: "Dr. Farhana Islam",
    email: "farhana.islam@medicare.demo",
    specialization: "Dermatology",
    qualifications: "MBBS, DDV (Dermatology)",
    experience: 6,
    consultationFee: 600,
    hospitalName: "Skin Glow Clinic",
    availableDays: ["Sat", "Mon", "Tue", "Thu"],
    availableSlots: ["09:00 AM", "10:00 AM", "03:00 PM", "04:00 PM"],
  },
];

async function seedDemo() {
  await connectDB(env.mongodbUri);
  const passwordHash = await bcrypt.hash("Demo@123", 10);

  const patient = await User.findOneAndUpdate(
    { email: "patient@medicare.demo" },
    {
      name: "Demo Patient",
      email: "patient@medicare.demo",
      passwordHash,
      role: "patient",
      status: "active",
      provider: "credentials",
    },
    { upsert: true, returnDocument: "after", runValidators: true }
  );

  for (const d of DEMO_DOCTORS) {
    const user = await User.findOneAndUpdate(
      { email: d.email },
      {
        name: d.name,
        email: d.email,
        passwordHash,
        role: "doctor",
        status: "active",
        provider: "credentials",
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );

    const doctor = await Doctor.findOneAndUpdate(
      { userId: user._id },
      {
        userId: user._id,
        doctorName: d.name,
        email: d.email,
        specialization: d.specialization,
        qualifications: d.qualifications,
        experience: d.experience,
        consultationFee: d.consultationFee,
        hospitalName: d.hospitalName,
        availableDays: d.availableDays,
        availableSlots: d.availableSlots,
        verificationStatus: "verified",
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );

    // One completed paid appointment + review per demo doctor, for ratings.
    const appt = await Appointment.findOneAndUpdate(
      { patientId: patient._id, doctorId: doctor._id },
      {
        patientId: patient._id,
        doctorId: doctor._id,
        appointmentDate: "2026-10-25",
        appointmentTime: d.availableSlots[0],
        symptoms: "General checkup",
        appointmentStatus: "completed",
        paymentStatus: "paid",
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );

    const rating = 4 + (d.experience % 2); // 4 or 5
    await Review.findOneAndUpdate(
      { appointmentId: appt._id },
      {
        patientId: patient._id,
        doctorId: doctor._id,
        appointmentId: appt._id,
        rating,
        reviewText: `Very satisfied with the consultation from ${d.name}. Highly recommended.`,
      },
      { upsert: true, runValidators: true }
    );

    const [agg] = await Review.aggregate([
      { $match: { doctorId: doctor._id } },
      { $group: { _id: null, avg: { $avg: "$rating" }, total: { $sum: 1 } } },
    ]);
    await Doctor.findByIdAndUpdate(doctor._id, {
      avgRating: agg ? Math.round(agg.avg * 10) / 10 : 0,
      totalReviews: agg ? agg.total : 0,
    });
  }

  console.log(`Demo seed ready: ${DEMO_DOCTORS.length} doctors, 1 patient (patient@medicare.demo / Demo@123)`);
  process.exit(0);
}

if (require.main === module) {
  seedDemo().catch((err) => {
    console.error("Seed failed:", err.message);
    process.exit(1);
  });
}

module.exports = seedDemo;
