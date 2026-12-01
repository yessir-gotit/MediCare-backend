// node --test src/controllers/auth.controller.test.js
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/medicare_test_dummy";
process.env.JWT_SECRET = "test-secret";
process.env.CLIENT_URL = "http://localhost:3000";
process.env.GOOGLE_CLIENT_ID = "test-client-id";

const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const app = require("../app");

const originalFindOne = User.findOne;
const originalCreate = User.create;
const originalDoctorCreate = Doctor.create;
const originalFetch = global.fetch;
// The controller's own Google lookup is stubbed, so keep the real one for our requests.
const httpFetch = global.fetch;

let server;
let baseUrl;
let userResult;
let googleProfile;

// Mongoose users expose toSafeJSON; a bare object stub needs the same shape.
function googleAccount(overrides = {}) {
  return {
    _id: "64b7f0c2a1b2c3d4e5f60708",
    email: "new@example.com",
    role: "patient",
    provider: "google",
    roleChosen: true,
    status: "active",
    toSafeJSON() {
      const { toSafeJSON, ...rest } = this;
      return rest;
    },
    ...overrides,
  };
}

function signIn() {
  return httpFetch(`${baseUrl}/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accessToken: "a".repeat(30) }),
  }).then(async (res) => ({ status: res.status, body: await res.json() }));
}

test.before(async () => {
  User.findOne = async () => userResult;
  global.fetch = async () => ({ ok: true, json: async () => googleProfile });
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
});

test.beforeEach(() => {
  googleProfile = {
    aud: "test-client-id",
    email_verified: "true",
    email: "new@example.com",
    name: "New Person",
  };
  // Mongoose's own fetch never runs here, so the controller's Google call must not eat our stub.
  global.fetch = async () => ({ ok: true, json: async () => googleProfile });
});

test.after(async () => {
  User.findOne = originalFindOne;
  User.create = originalCreate;
  Doctor.create = originalDoctorCreate;
  global.fetch = originalFetch;
  await new Promise((resolve) => server.close(resolve));
});

test("a new Google signup is stored as an unchosen placeholder role", async () => {
  userResult = null;
  let stored;
  User.create = async (doc) => (stored = googleAccount(doc));
  const res = await signIn();
  assert.equal(res.status, 201);
  assert.equal(res.body.created, true);
  assert.equal(stored.roleChosen, false, "patient was a placeholder, not a choice");
  assert.equal(res.body.user.roleChosen, false, "client must see the unfinished flag");
});

test("a Google signup that asked for doctor is already decided", async () => {
  userResult = null;
  let stored;
  User.create = async (doc) => (stored = googleAccount(doc));
  Doctor.create = async () => ({});
  const res = await httpFetch(`${baseUrl}/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      accessToken: "a".repeat(30),
      role: "doctor",
      licenseNumber: "BMDC-A-1",
    }),
  });
  assert.equal(res.status, 201);
  assert.equal(stored.roleChosen, true);
});

test("an account that already picked a role still logs straight in", async () => {
  userResult = googleAccount();
  const res = await signIn();
  assert.equal(res.status, 200);
  assert.equal(res.body.created, false);
  assert.equal(res.body.user.roleChosen, true);
});
