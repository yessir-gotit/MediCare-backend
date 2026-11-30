const { Router } = require("express");
const { validate, z } = require("../middlewares/validate");
const protect = require("../middlewares/auth");
const authorize = require("../middlewares/role");
const prescriptions = require("../controllers/prescriptions.controller");

const router = Router();
router.use(protect);

const medication = z.object({
  name: z.string().trim().min(1),
  dosage: z.string().trim().min(1),
  frequency: z.string().trim().min(1),
  duration: z.string().trim().min(1),
});

router.post(
  "/",
  authorize("doctor"),
  validate(
    z.object({
      body: z.object({
        appointmentId: z.string().min(1),
        diagnosis: z.string().trim().min(2),
        medications: z.array(medication).min(1),
        notes: z.string().trim().max(2000).optional(),
      }),
    })
  ),
  prescriptions.create
);

router.patch(
  "/:id",
  validate(
    z.object({
      params: z.object({ id: z.string().min(1) }),
      body: z
        .object({
          diagnosis: z.string().trim().min(2).optional(),
          medications: z.array(medication).min(1).optional(),
          notes: z.string().trim().max(2000).optional(),
        })
        .strict(),
    })
  ),
  prescriptions.updateOne
);

router.get(
  "/appointment/:appointmentId",
  validate(z.object({ params: z.object({ appointmentId: z.string().min(1) }) })),
  prescriptions.forAppointment
);

router.get(
  "/mine",
  authorize("patient", "doctor"),
  validate(z.object({ query: z.object({ page: z.string().optional(), limit: z.string().optional() }) })),
  prescriptions.mine
);

router.get(
  "/:id/pdf",
  authorize("patient"),
  validate(z.object({ params: z.object({ id: z.string().regex(/^[0-9a-f]{24}$/i) }) })),
  prescriptions.downloadPdf
);

module.exports = router;
