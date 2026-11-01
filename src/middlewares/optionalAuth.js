const User = require("../models/User");
const { verifyToken } = require("../utils/jwt");

// Attaches req.user when a valid Bearer token is present, otherwise continues
// anonymously. Used for public routes that reveal extra data to owner/admin.
async function optionalAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) return next();
    const decoded = verifyToken(header.slice(7));
    const user = await User.findById(decoded.id);
    if (user && user.status !== "suspended") req.user = user;
    return next();
  } catch {
    return next();
  }
}

module.exports = optionalAuth;
