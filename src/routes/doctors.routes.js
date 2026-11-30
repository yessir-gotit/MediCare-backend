const { Router } = require("express");
const { validate, z } = require("../middlewares/validate");
const protect = require("../middlewares/auth");
const optionalAuth = require("../middlewares/optionalAuth");
const authorize = require("../middlewares/role");
const doctors = require("../controllers/doctors.controller");

const router = Router();

const idParam = z.object({ params: z.object({ id: z.string().min(1) }) });

const doctorBody = z.object({
  doctorName: z.string().trim().min(2).optional(),
  specialization: z.string().trim().min(2),
  qualifications: z.string().trim().min(2),
  experience: z.number().min(0),
  consultationFee: z.number().min(0),
  hospitalName: z.string().trim().min(2),
  profileImage: z.string().url().optional().or(z.literal("")),
  availableDays: z.array(z.string().trim().min(1)).min(1),
  availableSlots: z.array(z.string().trim().min(1)).min(1),
  licenseNumber: z.string().trim().min(3).max(60).optional(),
  licenseDocumentUrl: z.string().url().optional().or(z.literal("")),
});

const decisionBody = z.object({
  body: z.object({ note: z.string().trim().max(500).optional() }).optional(),
});

// Public
router.get(
  "/",
  optionalAuth,
  validate(
    z.object({
      query: z.object({
        search: z.string().optional(),
        specialization: z.string().optional(),
        verificationStatus: z.enum(["pending", "verified", "rejected"]).optional(),
        sortBy: z.enum(["fee", "experience", "rating"]).optional(),
        order: z.enum(["asc", "desc"]).optional(),
        page: z.string().optional(),
        limit: z.string().optional(),
      }),
    })
  ),
  doctors.list
);
router.get("/featured", doctors.featured);

// Must stay above "/:id" so "me" is not read as an id.
router.get("/me", protect, authorize("doctor"), doctors.me);

// Public for verified profiles; owner/admin may view pending via token.
router.get("/:id", optionalAuth, validate(idParam), doctors.getOne);

// Doctor self-service (auth register auto-creates a placeholder profile,
// so POST is a fallback for accounts that predate that behavior).
router.post(
  "/",
  protect,
  authorize("doctor"),
  validate(z.object({ body: doctorBody })),
  doctors.create
);
router.patch(
  "/me",
  protect,
  authorize("doctor"),
  validate(z.object({ body: doctorBody.partial().strict() })),
  doctors.updateMe
);
// Admin verification
router.patch(
  "/:id/verify",
  protect,
  authorize("admin"),
  validate(idParam.and(decisionBody)),
  doctors.verify
);
router.patch(
  "/:id/reject",
  protect,
  authorize("admin"),
  validate(idParam.and(decisionBody)),
  doctors.reject
);
router.patch(
  "/:id/cancel-verification",
  protect,
  authorize("admin"),
  validate(idParam.and(decisionBody)),
  doctors.cancelVerification
);
router.delete("/:id", protect, validate(idParam), doctors.remove);

module.exports = router;
