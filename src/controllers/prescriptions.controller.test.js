// node --test src/controllers/prescriptions.controller.test.js
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/medicare_test_dummy";
process.env.JWT_SECRET = "test-secret";
process.env.CLIENT_URL = "http://localhost:3000";

const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Prescription = require("../models/Prescription");
const prescriptionPdf = require("../utils/prescriptionPdf");
const ApiError = require("../utils/ApiError");
const app = require("../app");

const OWNER = "64b7f0c2a1b2c3d4e5f60701";
const OTHER = "64b7f0c2a1b2c3d4e5f60702";
const RX_ID = "64b7f0c2a1b2c3d4e5f60703";
const PDF = Buffer.from("%PDF-1.4 fake");

let server;
let baseUrl;
let renderCalls = 0;
let renderResult;
let rxResult;
const users = {
  [OWNER]: { _id: OWNER, name: "Maya Hasan", role: "patient", status: "active" },
  [OTHER]: { _id: OTHER, name: "Other Patient", role: "patient", status: "active" },
  doctor: { _id: "64b7f0c2a1b2c3d4e5f60704", name: "Dr. Samira Noor", role: "doctor", status: "active" },
  admin: { _id: "64b7f0c2a1b2c3d4e5f60705", name: "Admin", role: "admin", status: "active" },
  suspended: { _id: "64b7f0c2a1b2c3d4e5f60706", name: "Suspended", role: "patient", status: "suspended" },
};
const usersById = new Map(Object.values(users).map((u) => [u._id, u]));
const originalFindById = User.findById;
const originalFindOne = Prescription.findOne;
const originalRender = prescriptionPdf.renderPrescriptionPdf;

function token(user) {
  return jwt.sign({ id: user._id, email: "fixture@example.com", role: user.role }, "test-secret");
}

function get(path, user) {
  return fetch(`${baseUrl}${path}`, {
    headers: user ? { Authorization: `Bearer ${token(user)}` } : {},
  });
}

function validRecord(overrides = {}) {
  return {
    _id: RX_ID,
    patientId: OWNER,
    createdAt: new Date("2027-01-15T10:00:00Z"),
    diagnosis: "Seasonal allergy",
    notes: "Drink water.",
    medications: [{ name: "Med A", dosage: "10 mg", frequency: "Once daily", duration: "5 days" }],
    appointmentId: { appointmentDate: "2027-01-14" },
    doctorId: { doctorName: "Dr. Samira Noor", specialization: "Internal Medicine", hospitalName: "Example Clinic" },
    ...overrides,
  };
}

// Mimics the chained .populate().populate() query and applies the ownership filter.
function stubPrescription() {
  Prescription.findOne = (filter) => {
    const match =
      rxResult &&
      filter._id === rxResult._id &&
      String(filter.patientId) === String(rxResult.patientId)
        ? rxResult
        : null;
    const query = {
      populate: (field, select) => {
        projections[field] = select;
        return query;
      },
      then: (resolve) => resolve(match),
    };
    return query;
  };
}
const projections = {};

test.before(async () => {
  User.findById = (id) => ({ then: (resolve) => resolve(usersById.get(String(id)) || null) });
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/prescriptions`;
});

test.beforeEach(() => {
  renderCalls = 0;
  renderResult = PDF;
  rxResult = validRecord();
  for (const key of Object.keys(projections)) delete projections[key];
  stubPrescription();
  prescriptionPdf.renderPrescriptionPdf = async () => {
    renderCalls += 1;
    if (renderResult instanceof Error) throw renderResult;
    return renderResult;
  };
});

test.after(async () => {
  User.findById = originalFindById;
  Prescription.findOne = originalFindOne;
  prescriptionPdf.renderPrescriptionPdf = originalRender;
  await new Promise((resolve) => server.close(resolve));
});

test("no token is rejected before any render", async () => {
  const res = await get(`/${RX_ID}/pdf`);
  assert.equal(res.status, 401);
  assert.equal(renderCalls, 0);
});

test("doctor, admin and suspended patient are forbidden and never reach the renderer", async () => {
  for (const user of [users.doctor, users.admin, users.suspended]) {
    const res = await get(`/${RX_ID}/pdf`, user);
    assert.equal(res.status, 403, `expected 403 for ${user.role}/${user.status}`);
  }
  assert.equal(renderCalls, 0);
});

test("malformed id is a 400 and never reaches the renderer", async () => {
  const res = await get("/not-an-object-id/pdf", users[OWNER]);
  assert.equal(res.status, 400);
  assert.equal(renderCalls, 0);
});

test("another patient and a nonexistent id get the identical 404", async () => {
  const other = await get(`/${RX_ID}/pdf`, users[OTHER]);
  rxResult = null;
  const missing = await get(`/${RX_ID}/pdf`, users[OWNER]);
  assert.equal(other.status, 404);
  assert.equal(missing.status, 404);
  assert.deepEqual(await other.json(), await missing.json());
  assert.equal(renderCalls, 0);
});

test("missing linked visit or prescriber data is a 409", async () => {
  for (const broken of [validRecord({ appointmentId: null }), validRecord({ doctorId: null })]) {
    rxResult = broken;
    const res = await get(`/${RX_ID}/pdf`, users[OWNER]);
    assert.equal(res.status, 409);
    assert.equal((await res.json()).message, "This prescription is missing visit details.");
  }
  assert.equal(renderCalls, 0);
});

test("a stored visit date that does not exist is a 409 and is never rendered", async () => {
  rxResult = validRecord({ appointmentId: { appointmentDate: "2027-02-30" } });
  const res = await get(`/${RX_ID}/pdf`, users[OWNER]);
  assert.equal(res.status, 409);
  assert.equal(res.headers.get("content-disposition"), null);
  assert.equal((await res.json()).message, "This prescription is missing visit details.");
  assert.equal(renderCalls, 0);
});

test("owner gets the PDF attachment with the exact projection", async () => {
  let rendered = null;
  prescriptionPdf.renderPrescriptionPdf = async (data) => {
    rendered = data;
    renderCalls += 1;
    return PDF;
  };

  const res = await get(`/${RX_ID}/pdf`, users[OWNER]);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.equal(res.headers.get("content-disposition"), `attachment; filename="prescription-${RX_ID}.pdf"`);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), PDF);
  assert.deepEqual(projections, {
    appointmentId: "appointmentDate",
    doctorId: "doctorName specialization hospitalName",
  });
  assert.equal(rendered.reference, RX_ID);
  assert.equal(rendered.patientName, "Maya Hasan");
  assert.equal(rendered.visitDate, "2027-01-14");
  assert.equal(rendered.doctorName, "Dr. Samira Noor");
  assert.equal(rendered.medications.length, 1);
});

test("a busy renderer returns JSON 503 without PDF headers", async () => {
  renderResult = new ApiError(503, "PDF generation is busy. Try again shortly.");
  const res = await get(`/${RX_ID}/pdf`, users[OWNER]);
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("content-type")?.includes("application/json"), true);
  assert.equal(res.headers.get("content-disposition"), null);
  assert.equal((await res.json()).message, "PDF generation is busy. Try again shortly.");
});
