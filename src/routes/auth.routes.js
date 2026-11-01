const { Router } = require("express");
const { validate, z } = require("../middlewares/validate");
const protect = require("../middlewares/auth");
const auth = require("../controllers/auth.controller");

const router = Router();

const emailField = z.string().trim().toLowerCase().email();

router.post(
  "/register",
  validate(
    z.object({
      body: z.object({
        name: z.string().trim().min(2),
        email: emailField,
        password: z.string().min(6),
        photo: z.string().url().optional().or(z.literal("")),
        role: z.enum(["patient", "doctor"]).optional(),
      }),
    })
  ),
  auth.register
);

router.post(
  "/login",
  validate(
    z.object({
      body: z.object({
        email: emailField,
        password: z.string().min(1),
      }),
    })
  ),
  auth.login
);

router.post(
  "/google",
  validate(
    z.object({
      body: z.object({
        email: emailField,
        name: z.string().trim().min(2),
        photo: z.string().url().optional().or(z.literal("")),
        role: z.enum(["patient", "doctor"]).optional(),
      }),
    })
  ),
  auth.google
);

router.get("/me", protect, auth.me);

module.exports = router;
