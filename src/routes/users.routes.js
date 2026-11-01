const { Router } = require("express");
const { validate, z } = require("../middlewares/validate");
const protect = require("../middlewares/auth");
const authorize = require("../middlewares/role");
const users = require("../controllers/users.controller");

const router = Router();
router.use(protect);

const idParam = z.object({ params: z.object({ id: z.string().min(1) }) });

router.get(
  "/",
  authorize("admin"),
  validate(
    z.object({
      query: z.object({
        page: z.string().optional(),
        limit: z.string().optional(),
        role: z.enum(["patient", "doctor", "admin"]).optional(),
        status: z.enum(["active", "suspended"]).optional(),
        search: z.string().optional(),
      }),
    })
  ),
  users.list
);

router.get("/:id", validate(idParam), users.getOne);

router.patch(
  "/:id",
  validate(
    z.object({
      params: z.object({ id: z.string().min(1) }),
      body: z
        .object({
          name: z.string().trim().min(2).optional(),
          photo: z.string().url().optional().or(z.literal("")),
          phone: z.string().optional(),
          gender: z.enum(["male", "female", "other", "prefer-not-to-say"]).optional(),
          role: z.enum(["patient", "doctor", "admin"]).optional(),
          status: z.enum(["active", "suspended"]).optional(),
        })
        .strict(),
    })
  ),
  users.updateOne
);

router.patch("/:id/suspend", authorize("admin"), validate(idParam), users.suspend);
router.patch("/:id/activate", authorize("admin"), validate(idParam), users.activate);
router.delete("/:id", authorize("admin"), validate(idParam), users.remove);

module.exports = router;
