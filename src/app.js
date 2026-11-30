const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");

const env = require("./config/env");
const notFound = require("./middlewares/notFound");
const errorHandler = require("./middlewares/error");
const authRoutes = require("./routes/auth.routes");
const usersRoutes = require("./routes/users.routes");
const doctorsRoutes = require("./routes/doctors.routes");
const appointmentsRoutes = require("./routes/appointments.routes");
const reviewsRoutes = require("./routes/reviews.routes");
const prescriptionsRoutes = require("./routes/prescriptions.routes");
const statsRoutes = require("./routes/stats.routes");
const { paymentsWebhookRouter, paymentsRouter } = require("./routes/payments.routes");

const app = express();

// Render runs the app behind its proxy; without this express-rate-limit
// keys every visitor off the shared proxy IP and morgan logs the proxy IP.
app.set("trust proxy", 1);

app.use(helmet());
app.use(
  cors({
    origin: [env.clientUrl, "http://localhost:3000"],
    credentials: true,
  })
);
app.use(cookieParser());
if (env.nodeEnv !== "test") app.use(morgan("dev"));

app.use(
  ["/api/v1/auth", "/api/v1/payments"],
  rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true })
);

app.get("/health", (_req, res) => {
  res.status(200).json({ success: true, message: "MediCare backend is running" });
});

app.get("/api/v1", (_req, res) => {
  res.status(200).json({ success: true, message: "MediCare API v1" });
});

// Stripe webhook needs the raw body, so it mounts before express.json().
app.use("/api/v1/payments", paymentsWebhookRouter);

app.use(express.json({ limit: "1mb" }));

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", usersRoutes);
app.use("/api/v1/doctors", doctorsRoutes);
app.use("/api/v1/appointments", appointmentsRoutes);
app.use("/api/v1/reviews", reviewsRoutes);
app.use("/api/v1/prescriptions", prescriptionsRoutes);
app.use("/api/v1/stats", statsRoutes);
app.use("/api/v1/payments", paymentsRouter);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
