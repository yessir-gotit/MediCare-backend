const { Router } = require("express");
const express = require("express");
const { validate, z } = require("../middlewares/validate");
const protect = require("../middlewares/auth");
const authorize = require("../middlewares/role");
const payments = require("../controllers/payments.controller");

const router = Router();

// Stripe webhook needs the raw body for signature verification and must be
// registered before any JSON parser touches it. Mounted separately in app.js.
router.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  payments.webhook
);

// JSON routes
const jsonRouter = Router();
jsonRouter.use(protect);

jsonRouter.post(
  "/create-intent",
  authorize("patient"),
  validate(z.object({ body: z.object({ appointmentId: z.string().min(1) }) })),
  payments.createIntent
);

jsonRouter.post(
  "/confirm",
  authorize("patient"),
  validate(
    z.object({
      body: z.object({
        appointmentId: z.string().min(1),
        paymentIntentId: z.string().min(1),
      }),
    })
  ),
  payments.confirm
);

jsonRouter.get("/mine", authorize("patient"), payments.mine);
jsonRouter.get("/", authorize("admin"), payments.listAll);

module.exports = { paymentsWebhookRouter: router, paymentsRouter: jsonRouter };
