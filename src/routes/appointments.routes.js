const { Router } = require("express");
const { validate, z } = require("../middlewares/validate");
const protect = require("../middlewares/auth");
const authorize = require("../middlewares/role");
const appointments = require("../controllers/appointments.controller");

const router = Router();
router.use(protect);

const idParam = z.object({ params: z.object({ id: z.string().min(1) }) });
const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

router.post(
  "/",
  authorize("patient"),
  validate(
    z.object({
      body: z.object({
        doctorId: z.string().min(1),
        appointmentDate: dateField,
        appointmentTime: z.string().trim().min(1),
        symptoms: z.string().trim().max(1000).optional(),
      }),
    })
  ),
  appointments.create
);

router.get(
  "/mine",
  authorize("patient", "doctor"),
  validate(
    z.object({
      query: z.object({
        status: z.enum(["pending", "accepted", "rejected", "completed", "cancelled"]).optional(),
        page: z.string().optional(),
        limit: z.string().optional(),
      }),
    })
  ),
  appointments.mine
);

router.get(
  "/",
  authorize("admin"),
  validate(
    z.object({
      query: z.object({
        status: z.enum(["pending", "accepted", "rejected", "completed", "cancelled"]).optional(),
        doctorId: z.string().optional(),
        date: z.string().optional(),
        page: z.string().optional(),
        limit: z.string().optional(),
      }),
    })
  ),
  appointments.listAll
);

router.get("/:id", validate(idParam), appointments.getOne);

router.patch("/:id/reschedule", authorize("patient"), validate(
  z.object({
    params: z.object({ id: z.string().min(1) }),
    body: z.object({ appointmentDate: dateField, appointmentTime: z.string().trim().min(1) }),
  })
), appointments.reschedule);

router.patch("/:id/cancel", validate(idParam), appointments.cancel);
router.patch("/:id/accept", authorize("doctor"), validate(idParam), appointments.accept);
router.patch("/:id/reject", authorize("doctor"), validate(idParam), appointments.reject);
router.patch("/:id/complete", authorize("doctor"), validate(idParam), appointments.complete);

module.exports = router;
