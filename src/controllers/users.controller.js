const bcrypt = require("bcryptjs");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

function canAccess(targetId, reqUser) {
  return reqUser.role === "admin" || reqUser._id.toString() === targetId;
}

const list = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = {};
  if (req.query.role) filter.role = req.query.role;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    filter.$or = [
      { name: { $regex: req.query.search, $options: "i" } },
      { email: { $regex: req.query.search, $options: "i" } },
    ];
  }
  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);
  res.status(200).json({
    success: true,
    data: users.map((u) => u.toSafeJSON()),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

const getOne = asyncHandler(async (req, res) => {
  if (!canAccess(req.params.id, req.user))
    throw new ApiError(403, "Forbidden: insufficient role");
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, "User not found");
  res.status(200).json({ success: true, data: user.toSafeJSON() });
});

const updateOne = asyncHandler(async (req, res) => {
  if (!canAccess(req.params.id, req.user))
    throw new ApiError(403, "Forbidden: insufficient role");
  const allowed = ["name", "photo", "phone", "gender"];
  if (req.user.role === "admin") allowed.push("role", "status");
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }
  const user = await User.findByIdAndUpdate(req.params.id, updates, {
    returnDocument: "after",
    runValidators: true,
  });
  if (!user) throw new ApiError(404, "User not found");
  res.status(200).json({ success: true, data: user.toSafeJSON() });
});

const suspend = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { status: "suspended" },
    { returnDocument: "after" }
  );
  if (!user) throw new ApiError(404, "User not found");
  res.status(200).json({ success: true, data: user.toSafeJSON() });
});

const activate = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { status: "active" },
    { returnDocument: "after" }
  );
  if (!user) throw new ApiError(404, "User not found");
  res.status(200).json({ success: true, data: user.toSafeJSON() });
});

const remove = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) throw new ApiError(404, "User not found");
  res.status(200).json({ success: true, message: "User deleted" });
});

module.exports = { list, getOne, updateOne, suspend, activate, remove };
