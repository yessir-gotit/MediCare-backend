// node --test src/controllers/appointments.controller.test.js
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/medicare_test_dummy";
process.env.JWT_SECRET = "test-secret";

const test = require("node:test");
const assert = require("node:assert/strict");
const { assertSlotFree } = require("./appointments.controller");

const TODAY = "2027-01-12"; // Tuesday
const doctor = { availableDays: ["Sat", "Tue"], availableSlots: ["10:00 AM"] };

test("a working Saturday and today itself are bookable", () => {
  assert.doesNotThrow(() => assertSlotFree(doctor, "2027-01-16", "10:00 AM", TODAY));
  assert.doesNotThrow(() => assertSlotFree(doctor, TODAY, "10:00 AM", TODAY));
});

test("an unscheduled Sunday is rejected even though it is in the future", () => {
  assert.throws(() => assertSlotFree(doctor, "2027-01-17", "10:00 AM", TODAY), {
    statusCode: 400,
    message: "Doctor is not available on Sun",
  });
});

test("a past date is rejected", () => {
  assert.throws(() => assertSlotFree(doctor, "2027-01-11", "10:00 AM", TODAY), {
    statusCode: 400,
    message: "appointmentDate cannot be in the past",
  });
});

test("an impossible calendar date is rejected instead of being normalized", () => {
  assert.throws(() => assertSlotFree(doctor, "2027-02-30", "10:00 AM", TODAY), {
    statusCode: 400,
    message: "Invalid appointmentDate, use YYYY-MM-DD",
  });
});

test("a valid Tuesday with a time the doctor does not offer is rejected", () => {
  assert.throws(() => assertSlotFree(doctor, "2027-01-19", "11:00 AM", TODAY), {
    statusCode: 400,
    message: "Requested time slot is not offered by this doctor",
  });
});
