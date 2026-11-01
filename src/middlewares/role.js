const ApiError = require("../utils/ApiError");

function authorize(...allowed) {
  return (req, _res, next) => {
    if (!req.user) return next(new ApiError(401, "Not authorized"));
    if (!allowed.includes(req.user.role))
      return next(new ApiError(403, "Forbidden: insufficient role"));
    return next();
  };
}

module.exports = authorize;
