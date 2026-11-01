const { Router } = require("express");
const protect = require("../middlewares/auth");
const authorize = require("../middlewares/role");
const stats = require("../controllers/stats.controller");

const router = Router();

router.get("/public", stats.publicStats);
router.get("/admin", protect, authorize("admin"), stats.adminStats);

module.exports = router;
