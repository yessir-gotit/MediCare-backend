const bcrypt = require("bcryptjs");
const env = require("../config/env");
const connectDB = require("../config/db");
const User = require("../models/User");

async function seedAdmin() {
  if (!env.adminEmail || !env.adminPassword) {
    console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env first.");
    process.exit(1);
  }
  await connectDB(env.mongodbUri);
  const passwordHash = await bcrypt.hash(env.adminPassword, 10);
  const admin = await User.findOneAndUpdate(
    { email: env.adminEmail.toLowerCase() },
    {
      name: "Admin",
      email: env.adminEmail.toLowerCase(),
      passwordHash,
      role: "admin",
      status: "active",
      provider: "credentials",
    },
    { upsert: true, returnDocument: "after", runValidators: true }
  );
  console.log(`Admin ready: ${admin.email}`);
  process.exit(0);
}

if (require.main === module) {
  seedAdmin().catch((err) => {
    console.error("Seed failed:", err.message);
    process.exit(1);
  });
}

module.exports = seedAdmin;
