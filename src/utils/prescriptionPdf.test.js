// node --test src/utils/prescriptionPdf.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { renderPrescriptionPdf } = require("./prescriptionPdf");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-pdf-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

let seq = 0;
function write(name, buf) {
  const file = path.join(dir, `${name}.pdf`);
  fs.writeFileSync(file, buf);
  return file;
}
const pdfinfo = (file) => execFileSync("pdfinfo", [file], { encoding: "utf8" });
const pdftotext = (file) => execFileSync("pdftotext", [file, "-"], { encoding: "utf8" });
const pdffonts = (file) => execFileSync("pdffonts", [file], { encoding: "utf8" });
const pages = (file) => Number(pdfinfo(file).match(/Pages:\s+(\d+)/)[1]);

const base = {
  reference: "64b7f0c2a1b2c3d4e5f60718",
  patientName: "Maya Hasan",
  doctorName: "Dr. Samira Noor",
  specialization: "Internal Medicine",
  hospitalName: "Example Clinic",
  visitDate: "2027-01-14",
  issuedOn: new Date("2027-01-15T10:00:00Z"),
  diagnosis: "Illustrative diagnosis for layout review.",
  medications: [
    { name: "Medication A", dosage: "10 mg", frequency: "Twice daily", duration: "7 days" },
    { name: "Medication B", dosage: "5 mg", frequency: "Once daily", duration: "14 days" },
  ],
  notes: "Follow up in two weeks.",
};

test("short input renders one A4 page with searchable content and embedded site fonts", async () => {
  const file = write(`short-${++seq}`, await renderPrescriptionPdf(base));
  const info = pdfinfo(file);
  assert.equal(pages(file), 1);
  assert.match(info, /A4/);
  const text = pdftotext(file);
  for (const s of ["Prescription", "14 Jan 2027", "15 Jan 2027", "Maya Hasan", "Medication A", "Medication B", "Follow up in two weeks."])
    assert.ok(text.includes(s), `missing ${s}`);
  const fonts = pdffonts(file);
  assert.match(fonts, /SourceSerif4/);
  assert.match(fonts, /Geist/);
});

// Poppler extracts the tracked-out heading as "C ARE N O T ES", so match without whitespace.
const flatText = (file) => pdftotext(file).replace(/\s+/g, "").toUpperCase();

test("the Care notes heading appears only when notes exist", async () => {
  assert.ok(flatText(write(`notes-${++seq}`, await renderPrescriptionPdf(base))).includes("CARENOTES"));
  const file = write(`nonotes-${++seq}`, await renderPrescriptionPdf({ ...base, notes: "" }));
  assert.ok(!flatText(file).includes("CARENOTES"));
});

test("long content paginates on A4 with the last row and repeated header", async () => {
  const medications = Array.from({ length: 32 }, (_, i) => ({
    name: `Medication ${i + 1}`,
    dosage: `${i + 1} mg`,
    frequency: "Once daily",
    duration: "5 days",
  }));
  medications[31].name = "SENTINEL-LAST-ROW";
  const file = write(
    `long-${++seq}`,
    await renderPrescriptionPdf({
      ...base,
      diagnosis: "Long diagnosis. ".repeat(200),
      notes: "Line one.\nLine two.\nLine three.",
      medications,
    })
  );
  assert.ok(pages(file) > 1);
  const text = pdftotext(file);
  // pdftotext can insert a space inside a tight glyph run; compare without whitespace
  assert.ok(text.replace(/\s+/g, "").includes("SENTINEL-LAST-ROW"));
  // With -layout the header row keeps all four labels on one line per page.
  const layout = execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
  const headerPages = layout.split("\f").filter((t) => {
    const flat = t.replace(/\s+/g, "").toUpperCase();
    return ["MEDICATION", "DOSAGE", "FREQUENCY", "DURATION"].every((label) => flat.includes(label));
  }).length;
  assert.ok(headerPages > 1, "table header repeated");
  for (const page of pdfinfo(file).matchAll(/size: ([\d.]+ x [\d.]+)/g)) assert.match(page[1], /594\.9\d* x 841\.9/);
});

test("an oversized medication name leaves the other columns readable", async () => {
  const longName = Array.from({ length: 1250 }, (_, i) => `MED${String(i).padStart(4, "0")}`).join(" ");
  const file = write(
    `wide-${++seq}`,
    await renderPrescriptionPdf({
      ...base,
      medications: [
        { name: longName, dosage: "DXVAL", frequency: "FXVAL", duration: "TXVAL" },
        { name: "Final medication", dosage: "1 mg", frequency: "Once daily", duration: "1 day" },
      ],
    })
  );
  assert.ok(pages(file) > 1, "long field paginates");
  const text = pdftotext(file);
  for (const marker of ["MED0000", "MED1249", "DXVAL", "FXVAL", "TXVAL", "Final medication"])
    assert.ok(text.includes(marker), `missing ${marker}`);
});

test("Bengali text stays searchable and embeds the Bengali face", async () => {
  const file = write(
    `bengali-${++seq}`,
    await renderPrescriptionPdf({ ...base, patientName: "মায়া হাসান", diagnosis: "সাধারণ রোগ নির্ণয়" })
  );
  const text = pdftotext(file);
  assert.ok(text.includes("মায়া হাসান"));
  assert.match(pdffonts(file), /NotoSansBengali/);
});

test("medication markup is rendered as literal text", async () => {
  const file = write(
    `escape-${++seq}`,
    await renderPrescriptionPdf({
      ...base,
      medications: [{ name: "<b>literal</b> & text", dosage: "1 mg", frequency: "Once daily", duration: "1 day" }],
    })
  );
  const text = pdftotext(file);
  assert.ok(text.includes("<b>literal</b> & text"));
});

test("a failure while preparing the document is a generic 503 and frees the slot", async () => {
  const originalReadFileSync = fs.readFileSync;
  fs.readFileSync = (file, ...rest) => {
    if (String(file).endsWith("noto-sans-bengali.ttf")) throw new Error("ENOENT: simulated missing font");
    return originalReadFileSync(file, ...rest);
  };
  try {
    await assert.rejects(renderPrescriptionPdf(base), {
      statusCode: 503,
      message: "PDF generation is unavailable. Try again shortly.",
    });
  } finally {
    fs.readFileSync = originalReadFileSync;
  }
  // The busy slot was released, so the next render succeeds.
  const buf = await renderPrescriptionPdf(base);
  assert.ok(Buffer.isBuffer(buf));
});

test("only one render runs at a time; a queued call is rejected with 503", async () => {
  const first = renderPrescriptionPdf(base);
  await assert.rejects(renderPrescriptionPdf(base), { statusCode: 503 });
  await first;
  // slot freed after the first render finishes
  const buf = await renderPrescriptionPdf(base);
  assert.ok(Buffer.isBuffer(buf));
});
