// node --test src/
const test = require("node:test");
const assert = require("node:assert/strict");
const { escapeRegex } = require("./doctors.controller");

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
