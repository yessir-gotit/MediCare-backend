const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { signToken } = require("../utils/jwt");

const PASSWORD_RULE = /^(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{6,}$/;

function authResponse(res, statusCode, user) {
  const token = signToken(user);
  res.status(statusCode).json({
    success: true,
    token,
    user: user.toSafeJSON(),
  });
}

const register = asyncHandler(async (req, res) => {
  const { name, email, password, photo, role } = req.body;

  if (!PASSWORD_RULE.test(password || "")) {
    throw new ApiError(
      400,
      "Password must be at least 6 characters with one number and one special character"
    );
  }

  const requestedRole = role === "doctor" ? "doctor" : "patient";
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
  const { accessToken, role } = req.body;

  if (!env.googleClientId)
    throw new ApiError(503, "Google login is not configured. Set GOOGLE_CLIENT_ID.");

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
    authResponse(res, 200, user);
    return;
  }

  user = await User.create({
    name,
    email,
    photo: picture,
    role: role === "doctor" ? "doctor" : "patient",
    provider: "google",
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
      profileImage: photo || undefined,
      availableDays: [],
      availableSlots: [],
      verificationStatus: "pending",
    });
  }

  authResponse(res, 201, user);
});

const me = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, user: req.user.toSafeJSON() });
});

module.exports = { register, login, google, me, PASSWORD_RULE };
