const { Router } = require("express");
const { validate, z } = require("../middlewares/validate");
const protect = require("../middlewares/auth");
const authorize = require("../middlewares/role");
const reviews = require("../controllers/reviews.controller");

const router = Router();

const idParam = z.object({ params: z.object({ id: z.string().min(1) }) });

router.get(
  "/doctor/:doctorId",
  validate(
    z.object({
      params: z.object({ doctorId: z.string().min(1) }),
      query: z.object({ page: z.string().optional(), limit: z.string().optional() }),
    })
  ),
  reviews.listForDoctor
);

router.use(protect);

router.get(
  "/mine",
  authorize("patient"),
  validate(z.object({ query: z.object({ page: z.string().optional(), limit: z.string().optional() }) })),
  reviews.mine
);

router.post(
  "/",
  authorize("patient"),
  validate(
    z.object({
      body: z.object({
        appointmentId: z.string().min(1),
        rating: z.number().int().min(1).max(5),
        reviewText: z.string().trim().min(2).max(1000),
      }),
    })
  ),
  reviews.create
);

router.patch(
  "/:id",
  authorize("patient"),
  validate(
    z.object({
      params: z.object({ id: z.string().min(1) }),
      body: z.object({
        rating: z.number().int().min(1).max(5).optional(),
        reviewText: z.string().trim().min(2).max(1000).optional(),
      }),
    })
  ),
  reviews.updateOne
);

router.delete("/:id", validate(idParam), reviews.remove);

module.exports = router;
