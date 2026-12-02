// node --test src/controllers/doctors.controller.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { escapeRegex } = require("./doctors.controller");

const ADMIN_ID = "64b7f0c2a1b2c3d4e5f60801";
const PATIENT_ID = "64b7f0c2a1b2c3d4e5f60802";
const DOCTOR_ID = "64b7f0c2a1b2c3d4e5f60803";

const users = {
  admin: { _id: ADMIN_ID, name: "Admin", email: "admin@example.com", role: "admin", status: "active" },
  patient: {
    _id: PATIENT_ID,
    name: "Patient",
    email: "patient@example.com",
    role: "patient",
    status: "active",
  },
};
const usersById = new Map(Object.values(users).map((u) => [u._id, u]));

let server;
let baseUrl;
let signToken;
let originalEnv;
let originalFindById;

function patchDecision(action, { user = users.admin, body } = {}) {
  const headers = { Authorization: `Bearer ${signToken(user)}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`${baseUrl}/${DOCTOR_ID}/${action}`, {
    method: "PATCH",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test.before(async () => {
  originalEnv = { ...process.env };
  process.env = {
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/medicare_test_dummy",
    CLIENT_URL: "http://localhost:3000",
    JWT_SECRET: randomBytes(32).toString("hex"),
    JWT_EXPIRES_IN: "7d",
  };

  const dotenv = require("dotenv");
  const dotenvMock = test.mock.method(dotenv, "config", () => ({}));
  let app, jwt;
  try {
    app = require("../app");
    jwt = require("../utils/jwt");
  } finally {
    dotenvMock.mock.restore();
  }
  signToken = jwt.signToken;

  const User = require("../models/User");
  originalFindById = User.findById;
  User.findById = (id) => ({
    then: (resolve) => resolve(usersById.get(String(id)) || null),
  });

  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/doctors`;
});

test.after(async () => {
  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    const User = require("../models/User");
    if (originalFindById) User.findById = originalFindById;
  } finally {
    if (originalEnv) process.env = originalEnv;
  }
});

function stubUpdate(t) {
  const Doctor = require("../models/Doctor");
  return t.mock.method(Doctor, "findByIdAndUpdate", (id, update) => ({ _id: id, ...update }));
}

test("escapeRegex neutralises regex metacharacters from user input", () => {
  const hostile = ".*+?^${}()|[]\\";
  const rx = new RegExp(escapeRegex(hostile), "i");
  // The escaped pattern only matches the literal string, never everything.
  assert.equal(rx.test("Dr. Ayesha Rahman"), false);
  assert.equal(rx.test(hostile), true);
});

test("escapeRegex keeps normal search terms usable as a partial match", () => {
  const rx = new RegExp(escapeRegex("neuro"), "i");
  assert.equal(rx.test("Neurology"), true);
  assert.equal(rx.test("Dr. Tanvir Ahmed"), false);
});

function assertDecision(update, status, note) {
  assert.equal(update.mock.calls.length, 1);
  const [id, changes] = update.mock.calls[0].arguments;
  assert.equal(id, DOCTOR_ID);
  assert.equal(changes.verificationStatus, status);
  assert.equal(changes.verificationNote, note);
  assert.equal(changes.verifiedBy, ADMIN_ID);
  assert.ok(changes.verifiedAt instanceof Date);
  assert.ok(Number.isFinite(changes.verifiedAt.getTime()));
}

async function expectSuccess(t, action, body, status, note) {
  const update = stubUpdate(t);
  const res = await patchDecision(action, { body });
  const json = await res.json();

  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assertDecision(update, status, note);
}

test("admin verify with no body verifies with no note", async (t) => {
  await expectSuccess(t, "verify", undefined, "verified", undefined);
});

test("admin cancel-verification with no body returns the doctor to pending", async (t) => {
  await expectSuccess(t, "cancel-verification", undefined, "pending", undefined);
});

test("admin reject keeps the supplied note", async (t) => {
  await expectSuccess(t, "reject", { note: "Check the license" }, "rejected", "Check the license");
});

test("an over-long rejection note is a 400 and writes nothing", async (t) => {
  const update = stubUpdate(t);
  const res = await patchDecision("reject", { body: { note: "x".repeat(501) } });

  assert.equal(res.status, 400);
  assert.equal(update.mock.calls.length, 0);
});

test("a patient cannot verify a doctor and nothing is written", async (t) => {
  const update = stubUpdate(t);
  const res = await patchDecision("verify", { user: users.patient });

  assert.equal(res.status, 403);
  assert.equal(update.mock.calls.length, 0);
});