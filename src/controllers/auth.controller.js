const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { signToken } = require("../utils/jwt");

const PASSWORD_RULE = /^(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{6,}$/;

function authResponse(res, statusCode, user, extra = {}) {
  const token = signToken(user);
  res.status(statusCode).json({
    success: true,
    token,
    user: user.toSafeJSON(),
    ...extra,
  });
}

const register = asyncHandler(async (req, res) => {
  const { name, email, password, photo, role, licenseNumber, licenseDocumentUrl } = req.body;

  if (!PASSWORD_RULE.test(password || "")) {
    throw new ApiError(
      400,
      "Password must be at least 6 characters with one number and one special character"
    );
  }

  const requestedRole = role === "doctor" ? "doctor" : "patient";
  // No credentials means no doctor account: the admin would have nothing to review.
  if (requestedRole === "doctor" && !licenseNumber) {
    throw new ApiError(400, "Add your medical license number to register as a doctor");
  }
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) throw new ApiError(409, "Email already registered");

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name,
    email,
    passwordHash,
    photo,
    role: requestedRole,
    provider: "credentials",
  });

  if (requestedRole === "doctor") {
    await Doctor.create({
      userId: user._id,
      doctorName: name,
      email: user.email,
      specialization: "General",
      qualifications: "To be updated",
      experience: 0,
      consultationFee: 0,
      hospitalName: "To be updated",
      profileImage: photo || undefined,
      availableDays: [],
      availableSlots: [],
      licenseNumber,
      licenseDocumentUrl: licenseDocumentUrl || undefined,
      verificationStatus: "pending",
    });
  }

  authResponse(res, 201, user);
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() }).select(
    "+passwordHash"
  );
  if (!user || !user.passwordHash)
    throw new ApiError(401, "Invalid email or password");
  if (user.status === "suspended")
    throw new ApiError(403, "Account suspended. Contact admin.");

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) throw new ApiError(401, "Invalid email or password");

  user.passwordHash = undefined;
  authResponse(res, 200, user);
});

const google = asyncHandler(async (req, res) => {
  const { accessToken, role, licenseNumber, licenseDocumentUrl } = req.body;

  if (!env.googleClientId)
    throw new ApiError(503, "Google login is not configured. Set GOOGLE_CLIENT_ID.");

  // A brand-new Google account starts as a patient; the client then sends the
  // user to a role picker. Only an explicit doctor request needs credentials here.
  const requestedRole = role === "doctor" ? "doctor" : "patient";
  if (requestedRole === "doctor" && !licenseNumber)
    throw new ApiError(400, "Add your medical license number to register as a doctor");

  // Token model: the browser holds an access token, so Google is asked who it belongs to.
  let profile;
  try {
    const response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!response.ok) throw new Error(`tokeninfo ${response.status}`);
    profile = await response.json();
  } catch {
    throw new ApiError(401, "Google sign-in failed. Please try again.");
  }

  // A token minted for another OAuth client must not grant a session here.
  if (profile.aud !== env.googleClientId)
    throw new ApiError(401, "Google sign-in failed. Please try again.");
  if (String(profile.email_verified) !== "true")
    throw new ApiError(401, "Google account email is not verified");

  const { email, picture } = profile;
  const name = profile.name || email.split("@")[0];

  let user = await User.findOne({ email: email.toLowerCase() });
  if (user) {
    if (user.status === "suspended")
      throw new ApiError(403, "Account suspended. Contact admin.");
    // Existing account: this was a login, not a signup, so no role picker.
    authResponse(res, 200, user, { created: false });
    return;
  }

  user = await User.create({
    name,
    email,
    photo: picture,
    role: requestedRole,
    provider: "google",
    // Landing as a patient is a placeholder, not a choice: the picker confirms it.
    roleChosen: requestedRole === "doctor",
  });

  if (user.role === "doctor") {
    await Doctor.create({
      userId: user._id,
      doctorName: name,
      email: user.email,
      specialization: "General",
      qualifications: "To be updated",
      experience: 0,
      consultationFee: 0,
      hospitalName: "To be updated",
      profileImage: picture || undefined,
      availableDays: [],
      availableSlots: [],
      licenseNumber,
      licenseDocumentUrl: licenseDocumentUrl || undefined,
      verificationStatus: "pending",
    });
  }

  authResponse(res, 201, user, { created: true });
});

// A Google signup lands as a patient, then chooses here. Only allowed once:
// an account that already has a doctor profile cannot switch back and forth.
const setRole = asyncHandler(async (req, res) => {
  const { role, licenseNumber, licenseDocumentUrl } = req.body;

  const existingProfile = await Doctor.findOne({ userId: req.user._id });
  // Once a doctor profile exists the role is settled; switching again would
  // orphan the profile and leave a stale role on the user document.
  if (existingProfile && req.user.role !== role)
    throw new ApiError(409, "This account already has a doctor profile");

  if (role === "doctor") {
    if (!licenseNumber)
      throw new ApiError(400, "Add your medical license number to register as a doctor");
    if (existingProfile) {
      // Re-submitting credentials puts a rejected profile back in the queue.
      existingProfile.licenseNumber = licenseNumber;
      if (licenseDocumentUrl) existingProfile.licenseDocumentUrl = licenseDocumentUrl;
      if (existingProfile.verificationStatus === "rejected") {
        existingProfile.verificationStatus = "pending";
        existingProfile.verificationNote = undefined;
        existingProfile.verifiedBy = undefined;
        existingProfile.verifiedAt = undefined;
      }
      await existingProfile.save();
    } else {
      await Doctor.create({
        userId: req.user._id,
        doctorName: req.user.name,
        email: req.user.email,
        specialization: "General",
        qualifications: "To be updated",
        experience: 0,
        consultationFee: 0,
        hospitalName: "To be updated",
        profileImage: req.user.photo || undefined,
        availableDays: [],
        availableSlots: [],
        licenseNumber,
        licenseDocumentUrl: licenseDocumentUrl || undefined,
        verificationStatus: "pending",
      });
    }
  }

  // Saving the same role again is a no-op reset, not an error.
  req.user.role = role;
  req.user.roleChosen = true;
  await req.user.save();
  res.status(200).json({ success: true, user: req.user.toSafeJSON() });
});

const me = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, user: req.user.toSafeJSON() });
});

module.exports = { register, login, google, setRole, me, PASSWORD_RULE };
