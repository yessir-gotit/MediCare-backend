// Dev-only launcher: boots an in-memory MongoDB, starts the API against it,
// and runs the demo seed. Not for production.
const { MongoMemoryServer } = require("mongodb-memory-server");
const { execFile } = require("node:child_process");

async function main() {
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  console.log(`In-memory MongoDB at ${uri}`);

  const env = {
    ...process.env,
    MONGODB_URI: uri,
    PORT: process.env.PORT || "5000",
    JWT_SECRET: process.env.JWT_SECRET || "dev-secret-change-me",
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",
    CLIENT_URL: process.env.CLIENT_URL || "http://localhost:3000",
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || "sk_test_dev",
    STRIPE_WEBHOOK_SECRET:
      process.env.STRIPE_WEBHOOK_SECRET || "whsec_test_dev",
  };

  // Demo content first, then the admin account from ADMIN_EMAIL/ADMIN_PASSWORD in .env.
  for (const script of ["src/scripts/seedDemo.js", "src/scripts/seedAdmin.js"]) {
    await new Promise((resolve, reject) => {
      const child = execFile("node", [script], { env });
      child.stdout.pipe(process.stdout);
      child.stderr.pipe(process.stderr);
      child.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`${script} exited ${code}`))
      );
    });
  }

  process.env.MONGODB_URI = uri;
  for (const [key, fallback] of [
    ["PORT", "5000"],
    ["JWT_SECRET", "dev-secret-change-me"],
    ["JWT_EXPIRES_IN", "7d"],
    ["CLIENT_URL", "http://localhost:3000"],
    ["STRIPE_SECRET_KEY", "sk_test_dev"],
    ["STRIPE_WEBHOOK_SECRET", "whsec_test_dev"],
  ]) {
    if (!process.env[key]) process.env[key] = fallback;
  }

  const { start } = require("./server");
  await start();

  process.on("SIGINT", async () => {
    await mongod.stop();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("dev-memory failed:", err.message);
  process.exit(1);
});
