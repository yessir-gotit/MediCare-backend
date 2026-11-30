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
        // Doctors must prove they are doctors before the admin queue can approve them.
        licenseNumber: z.string().trim().min(3).max(60).optional(),
        licenseDocumentUrl: z.string().url().optional().or(z.literal("")),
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
        accessToken: z.string().min(20),
        role: z.enum(["patient", "doctor"]).optional(),
        licenseNumber: z.string().trim().min(3).max(60).optional(),
        licenseDocumentUrl: z.string().url().optional().or(z.literal("")),
      }),
    })
  ),
  auth.google
);

router.get("/me", protect, auth.me);

// Post-Google-signup role choice, with credentials when becoming a doctor.
router.patch(
  "/role",
  protect,
  validate(
    z.object({
      body: z.object({
        role: z.enum(["patient", "doctor"]),
        licenseNumber: z.string().trim().min(3).max(60).optional(),
        licenseDocumentUrl: z.string().url().optional().or(z.literal("")),
      }),
    })
  ),
  auth.setRole
);

module.exports = router;
