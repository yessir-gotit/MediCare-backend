// Seeds demo content: verified doctors, demo patients, and reviews.
// Usage: npm run seed:demo
// Safe to re-run: uses upserts keyed on email / appointment.
const bcrypt = require("bcryptjs");
const env = require("../config/env");
const connectDB = require("../config/db");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const Review = require("../models/Review");
const Payment = require("../models/Payment");

const DEMO_PASSWORD = "Demo@123";

// Index into DEMO_PATIENTS, so reviews read as different people on the home page.
const DEMO_PATIENTS = [
  { name: "Demo Patient", email: "patient@medicare.demo" },
  { name: "Rahima Khatun", email: "rahima@medicare.demo" },
  { name: "Sabbir Hossain", email: "sabbir@medicare.demo" },
];

const DEMO_DOCTORS = [
  {
    name: "Dr. Ayesha Rahman",
    email: "ayesha.rahman@medicare.demo",
    specialization: "Cardiology",
    qualifications: "MBBS, MD (Cardiology)",
    experience: 12,
    consultationFee: 800,
    hospitalName: "City Heart Hospital",
    licenseNumber: "BMDC-A-45127",
    availableDays: ["Sat", "Sun", "Mon", "Wed"],
    availableSlots: ["10:00 AM", "11:00 AM", "05:00 PM", "06:00 PM"],
    reviews: [
      { patient: 0, rating: 5, text: "Explained every report in plain language and never rushed the visit." },
      { patient: 1, rating: 5, text: "Booked at 9 in the morning, seen the same evening. The digital prescription saved a pharmacy trip." },
    ],
  },
  {
    name: "Dr. Tanvir Ahmed",
    email: "tanvir.ahmed@medicare.demo",
    specialization: "Neurology",
    qualifications: "MBBS, MS (Neurology)",
    experience: 9,
    consultationFee: 700,
    hospitalName: "Neuro Care Center",
    licenseNumber: "BMDC-A-39882",
    availableDays: ["Sun", "Tue", "Thu"],
    availableSlots: ["09:00 AM", "10:00 AM", "04:00 PM"],
    reviews: [
      { patient: 2, rating: 5, text: "My father's follow-ups used to cost a whole day. Now we pick a slot, pay online, and walk straight in." },
      { patient: 0, rating: 4, text: "Thorough with the migraine history. Waiting time was slightly longer than the booked slot." },
    ],
  },
  {
    name: "Dr. Nusrat Jahan",
    email: "nusrat.jahan@medicare.demo",
    specialization: "Pediatrics",
    qualifications: "MBBS, DCH (Pediatrics)",
    experience: 7,
    consultationFee: 500,
    hospitalName: "Shishu Children's Hospital",
    licenseNumber: "BMDC-A-51204",
    availableDays: ["Sat", "Mon", "Wed", "Thu"],
    availableSlots: ["10:00 AM", "12:00 PM", "06:00 PM"],
    reviews: [
      { patient: 1, rating: 5, text: "Wonderful with my daughter. She actually looked forward to the follow-up." },
    ],
  },
  {
    name: "Dr. Kamal Hossain",
    email: "kamal.hossain@medicare.demo",
    specialization: "Orthopedics",
    qualifications: "MBBS, MS (Ortho)",
    experience: 15,
    consultationFee: 900,
    hospitalName: "Ortho Plus Clinic",
    licenseNumber: "BMDC-A-28719",
    availableDays: ["Sun", "Tue", "Wed"],
    availableSlots: ["11:00 AM", "12:00 PM", "05:00 PM"],
    reviews: [
      { patient: 2, rating: 4, text: "Straight answer on whether I needed surgery. Physio plan worked within six weeks." },
    ],
  },
  {
    name: "Dr. Farhana Islam",
    email: "farhana.islam@medicare.demo",
    specialization: "Dermatology",
    qualifications: "MBBS, DDV (Dermatology)",
    experience: 6,
    consultationFee: 600,
    hospitalName: "Skin Glow Clinic",
    licenseNumber: "BMDC-A-60341",
    availableDays: ["Sat", "Mon", "Tue", "Thu"],
    availableSlots: ["09:00 AM", "10:00 AM", "03:00 PM", "04:00 PM"],
    reviews: [
      { patient: 0, rating: 5, text: "The fee shown at booking was exactly what I paid. No surprises at the counter." },
      { patient: 1, rating: 4, text: "Clear skincare routine, and the eczema cleared in three weeks." },
    ],
  },
  {
    name: "Dr. Shahriar Kabir",
    email: "shahriar.kabir@medicare.demo",
    specialization: "Cardiology",
    qualifications: "MBBS, FCPS (Cardiology), FACC",
    experience: 18,
    consultationFee: 1100,
    hospitalName: "United Heart Institute",
    licenseNumber: "BMDC-A-33458",
    availableDays: ["Sat", "Mon", "Wed", "Thu"],
    availableSlots: ["08:00 AM", "09:00 AM", "07:00 PM"],
    reviews: [
      { patient: 2, rating: 4, text: "Senior and precise. Worth the higher fee for a second opinion before the angiogram." },
    ],
  },
  {
    name: "Dr. Meherun Nesa",
    email: "meherun.nesa@medicare.demo",
    specialization: "Neurology",
    qualifications: "MBBS, MD (Neurology)",
    experience: 11,
    consultationFee: 950,
    hospitalName: "Neuro Care Center",
    licenseNumber: "BMDC-A-42110",
    availableDays: ["Sun", "Tue", "Sat"],
    availableSlots: ["10:00 AM", "02:00 PM", "06:00 PM"],
    reviews: [
      { patient: 1, rating: 5, text: "Read the MRI herself instead of trusting the report summary. Rare and reassuring." },
      { patient: 0, rating: 5, text: "Seizure medication adjusted with a clear written plan. Follow-up was easy to book." },
    ],
  },
  {
    name: "Dr. Raqib Hasan",
    email: "raqib.hasan@medicare.demo",
    specialization: "General",
    qualifications: "MBBS, DGM",
    experience: 4,
    consultationFee: 350,
    hospitalName: "Green Road Family Clinic",
    licenseNumber: "BMDC-A-57623",
    availableDays: ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu"],
    availableSlots: ["09:00 AM", "12:00 PM", "05:00 PM", "08:00 PM"],
    reviews: [
      { patient: 2, rating: 4, text: "Cheapest consult in the list and still took twenty minutes with me." },
    ],
  },
  {
    name: "Dr. Sanjida Akter",
    email: "sanjida.akter@medicare.demo",
    specialization: "Pediatrics",
    qualifications: "MBBS, DCH, MD (Pediatrics)",
    experience: 8,
    consultationFee: 550,
    hospitalName: "Shishu Children's Hospital",
    licenseNumber: "BMDC-A-24690",
    availableDays: ["Sat", "Sun", "Wed", "Thu"],
    availableSlots: ["10:00 AM", "11:00 AM", "04:00 PM"],
    reviews: [
      { patient: 0, rating: 5, text: "Vaccination schedule written out clearly. Answered every anxious first-time-parent question." },
      { patient: 1, rating: 4, text: "Good with a feverish toddler, and the prescription was easy to follow." },
    ],
  },
  {
    name: "Dr. Imran Chowdhury",
    email: "imran.chowdhury@medicare.demo",
    specialization: "Orthopedics",
    qualifications: "MBBS, MS (Ortho), Fellowship (Spine)",
    experience: 13,
    consultationFee: 1000,
    hospitalName: "Ortho Plus Clinic",
    licenseNumber: "BMDC-A-48901",
    availableDays: ["Sun", "Mon", "Thu"],
    availableSlots: ["09:00 AM", "01:00 PM", "06:00 PM"],
    reviews: [
      { patient: 1, rating: 3, text: "Excellent spine knowledge, but the clinic ran an hour behind the booked slot." },
      { patient: 2, rating: 4, text: "Recommended conservative treatment first instead of pushing for surgery." },
    ],
  },
  {
    name: "Dr. Lamia Sultana",
    email: "lamia.sultana@medicare.demo",
    specialization: "Dermatology",
    qualifications: "MBBS, DDV, FCPS (Dermatology)",
    experience: 10,
    consultationFee: 850,
    hospitalName: "Skin Glow Clinic",
    licenseNumber: "BMDC-A-31377",
    availableDays: ["Sat", "Tue", "Wed", "Thu"],
    availableSlots: ["11:00 AM", "03:00 PM", "05:00 PM"],
    reviews: [
      { patient: 0, rating: 5, text: "Finally diagnosed an allergy three other clinics missed." },
    ],
  },
  {
    name: "Dr. Jahangir Alam",
    email: "jahangir.alam@medicare.demo",
    specialization: "General",
    qualifications: "MBBS, MPH",
    experience: 20,
    consultationFee: 400,
    hospitalName: "City Heart Hospital",
    licenseNumber: "BMDC-A-55284",
    availableDays: ["Sat", "Sun", "Mon", "Tue", "Wed"],
    availableSlots: ["08:00 AM", "10:00 AM", "02:00 PM"],
    reviews: [
      { patient: 1, rating: 5, text: "Twenty years of experience shows. Sent me to the right specialist instead of guessing." },
      { patient: 2, rating: 5, text: "Calm, practical, and honest about what needed no treatment at all." },
    ],
  },
];

// Upcoming bookings for the demo patient: one still payable, one accepted and paid.
const UPCOMING = [
  { doctor: 0, inDays: 3, status: "pending", paid: false, symptoms: "Chest tightness after exercise" },
  { doctor: 7, inDays: 5, status: "accepted", paid: true, symptoms: "Seasonal fever and cough" },
];

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Next UTC date at least `minDays` out that the doctor actually works.
function nextWorkingDate(doctor, minDays) {
  for (let i = minDays; i < minDays + 14; i++) {
    const date = new Date(Date.now() + i * 86400000).toISOString().slice(0, 10);
    if (doctor.availableDays.includes(DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()]))
      return date;
  }
  return new Date(Date.now() + minDays * 86400000).toISOString().slice(0, 10);
}

async function seedDemo() {
  await connectDB(env.mongodbUri);
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const patients = [];
  for (const p of DEMO_PATIENTS) {
    const user = await User.findOneAndUpdate(
      { email: p.email },
      {
        name: p.name,
        email: p.email,
        passwordHash,
        role: "patient",
        status: "active",
        provider: "credentials",
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );
    patients.push(user);
  }

  let reviewCount = 0;
  const seededDoctors = [];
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
        licenseNumber: d.licenseNumber,
        availableDays: d.availableDays,
        availableSlots: d.availableSlots,
        verificationStatus: "verified",
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );

    // Reviews are gated on a completed + paid visit, so each one gets its own appointment.
    for (const [i, r] of d.reviews.entries()) {
      const patient = patients[r.patient % patients.length];
      const appt = await Appointment.findOneAndUpdate(
        { patientId: patient._id, doctorId: doctor._id, appointmentDate: `2026-10-${25 - i * 7}` },
        {
          patientId: patient._id,
          doctorId: doctor._id,
          appointmentDate: `2026-10-${25 - i * 7}`,
          appointmentTime: d.availableSlots[i % d.availableSlots.length],
          symptoms: "General checkup",
          appointmentStatus: "completed",
          paymentStatus: "paid",
        },
        { upsert: true, returnDocument: "after", runValidators: true }
      );

      await Review.findOneAndUpdate(
        { appointmentId: appt._id },
        {
          patientId: patient._id,
          doctorId: doctor._id,
          appointmentId: appt._id,
          rating: r.rating,
          reviewText: r.text,
        },
        { upsert: true, runValidators: true }
      );
      reviewCount++;
    }

    const [agg] = await Review.aggregate([
      { $match: { doctorId: doctor._id } },
      { $group: { _id: null, avg: { $avg: "$rating" }, total: { $sum: 1 } } },
    ]);
    await Doctor.findByIdAndUpdate(doctor._id, {
      avgRating: agg ? Math.round(agg.avg * 10) / 10 : 0,
      totalReviews: agg ? agg.total : 0,
    });
    seededDoctors.push(doctor);
  }

  for (const u of UPCOMING) {
    const doctor = seededDoctors[u.doctor];
    const patient = patients[0];
    const appointmentDate = nextWorkingDate(doctor, u.inDays);
    const appt = await Appointment.findOneAndUpdate(
      { patientId: patient._id, doctorId: doctor._id, appointmentDate },
      {
        patientId: patient._id,
        doctorId: doctor._id,
        appointmentDate,
        appointmentTime: doctor.availableSlots[0],
        symptoms: u.symptoms,
        appointmentStatus: u.status,
        paymentStatus: u.paid ? "paid" : "unpaid",
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );

    if (!u.paid) continue;
    const transactionId = `pi_seed_${appt._id}`;
    await Payment.findOneAndUpdate(
      { appointmentId: appt._id },
      {
        appointmentId: appt._id,
        patientId: patient._id,
        doctorId: doctor._id,
        amount: doctor.consultationFee,
        currency: "bdt",
        transactionId,
        paymentStatus: "succeeded",
        paymentDate: new Date(),
      },
      { upsert: true, returnDocument: "after", runValidators: true }
    );
    appt.stripePaymentIntentId = transactionId;
    await appt.save();
  }

  console.log(
    `Demo seed ready: ${DEMO_DOCTORS.length} doctors, ${DEMO_PATIENTS.length} patients, ${reviewCount} reviews, ` +
      `${UPCOMING.length} upcoming appointments (${DEMO_PATIENTS[0].email} / ${DEMO_PASSWORD})`
  );
  process.exit(0);
}

if (require.main === module) {
  seedDemo().catch((err) => {
    console.error("Seed failed:", err.message);
    process.exit(1);
  });
}

module.exports = seedDemo;
