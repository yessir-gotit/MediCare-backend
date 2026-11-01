const { z } = require("zod");
const ApiError = require("../utils/ApiError");

function validate(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse({
      body: req.body,
      query: req.query,
      params: req.params,
    });
    if (!result.success) {
      const message = result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      return next(new ApiError(400, message));
    }
    req.validated = result.data;
    return next();
  };
}

module.exports = { validate, z };
