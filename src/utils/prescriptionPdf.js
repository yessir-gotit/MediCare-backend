const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const ApiError = require("./ApiError");

const FONT_DIR = path.join(__dirname, "..", "prescription-fonts");
const LAUNCH_TIMEOUT = 10000;
const RENDER_DEADLINE = 20000;

const fonts = new Map();
function fontSource(file) {
  if (!fonts.has(file)) {
    fonts.set(file, fs.readFileSync(path.join(FONT_DIR, file)).toString("base64"));
  }
  return `url(data:font/woff2;base64,${fonts.get(file)}) format("woff2")`;
}

const esc = (value) =>
  String(value == null ? "" : value).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

// visitDate is the existing UTC date-only "YYYY-MM-DD" string, formatted as a date rather than parsed as an instant.
function formatDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : dateFormat.format(value);
  const [y, m, d] = String(value).split("-").map(Number);
  return dateFormat.format(new Date(Date.UTC(y, m - 1, d)));
}

function styles() {
  return `
@font-face { font-family: "Source Serif 4"; src: ${fontSource("source-serif-4.woff2")}; font-weight: 200 900; font-style: normal; }
@font-face { font-family: "Geist"; src: ${fontSource("geist.woff2")}; font-weight: 100 900; font-style: normal; }
@font-face { font-family: "Noto Sans Bengali"; src: url(data:font/ttf;base64,${fs
    .readFileSync(path.join(FONT_DIR, "noto-sans-bengali.ttf"))
    .toString("base64")}) format("truetype"); font-weight: 400; font-style: normal; }
@page { size: A4; margin: 16mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: "Geist", "Noto Sans Bengali", sans-serif; color: oklch(0.29 0.012 90); font-size: 10.5pt; line-height: 1.5; overflow-wrap: anywhere; }
.sheet { border-top: 1.5px solid oklch(0.42 0.085 197); padding-top: 12mm; }
.wordmark { display: flex; align-items: baseline; gap: 8px; line-height: 16px; padding-bottom: 8mm; border-bottom: 1px solid oklch(0.905 0.007 90); }
.wordmark .one { font-family: "Source Serif 4", serif; font-size: 22.4px; font-weight: 600; letter-spacing: -0.035em; color: oklch(0.29 0.012 90); }
.wordmark .two { font-family: "Geist", sans-serif; font-size: 9.92px; font-weight: 600; letter-spacing: 0.28em; color: oklch(0.42 0.085 197); }
.eyebrow { margin: 9mm 0 2.5mm; font-size: 8pt; font-weight: 600; letter-spacing: 0.18em; text-transform: uppercase; color: oklch(0.42 0.085 197); }
h1 { margin: 0; font-family: "Source Serif 4", serif; font-size: 42pt; font-weight: 500; line-height: 1; letter-spacing: -0.02em; color: oklch(0.36 0.08 197); }
.reference { margin: 3mm 0 0; font-size: 10.5pt; color: oklch(0.5 0.015 90); }
.panel { margin: 8mm 0 0; border: 1px solid oklch(0.905 0.007 90); border-radius: 3mm; background: oklch(0.986 0.004 90); display: grid; grid-template-columns: 1fr 1fr; overflow: hidden; }
.cell { padding: 4.5mm 6mm; }
.cell:nth-child(-n+2) { border-bottom: 1px solid oklch(0.905 0.007 90); }
.cell:nth-child(odd) { border-right: 1px solid oklch(0.905 0.007 90); }
.label { font-size: 7.5pt; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: oklch(0.5 0.015 90); }
.value { margin-top: 2mm; font-size: 12pt; font-weight: 600; }
.sub { margin-top: 1mm; font-size: 9.5pt; color: oklch(0.5 0.015 90); }
h2 { margin: 8mm 0 2mm; break-after: avoid; font-family: "Source Serif 4", serif; font-size: 19pt; font-weight: 500; color: oklch(0.36 0.08 197); }
.prose { margin: 0; white-space: pre-wrap; }
table { break-inside: auto; width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 2.5mm; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { text-align: left; font-size: 7.5pt; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: oklch(0.38 0.07 197); background: oklch(0.94 0.025 197); padding: 3.5mm 5mm; }
th:first-child { border-radius: 2mm 0 0 2mm; }
th:last-child { border-radius: 0 2mm 2mm 0; }
td { padding: 3.5mm 5mm; border-bottom: 1px solid oklch(0.905 0.007 90); vertical-align: top; }
td:first-child { font-weight: 600; }
.notes { margin-top: 8mm; padding: 4.5mm 6mm; break-inside: avoid; border-left: 3px solid oklch(0.42 0.085 197); border-radius: 0 2mm 2mm 0; background: oklch(0.94 0.025 197); }
.notes .label { color: oklch(0.38 0.07 197); }
.notes .prose { margin-top: 2mm; }
footer { margin-top: 8mm; padding-top: 3.5mm; border-top: 1px solid oklch(0.905 0.007 90); display: flex; justify-content: space-between; font-size: 8.5pt; color: oklch(0.5 0.015 90); }
footer strong { color: oklch(0.29 0.012 90); }
`;
}

function buildHtml(data) {
  const care = [data.specialization, data.hospitalName].filter(Boolean);
  const rows = (data.medications || [])
    .map(
      (m) =>
        `<tr><td>${esc(m.name)}</td><td>${esc(m.dosage)}</td><td>${esc(
          m.frequency
        )}</td><td>${esc(m.duration)}</td></tr>`
    )
    .join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Prescription</title><style>${styles()}</style></head>
<body><div class="sheet">
  <div class="wordmark"><span class="one">medicare</span><span class="two">CONNECT</span></div>
  <p class="eyebrow">Care document</p>
  <h1>Prescription</h1>
  <p class="reference">Prescription no. ${esc(data.reference)}</p>
  <div class="panel">
    <div class="cell"><div class="label">Patient</div><div class="value">${esc(data.patientName)}</div></div>
    <div class="cell"><div class="label">Prescriber</div><div class="value">${esc(
      data.doctorName
    )}</div>${care.length ? `<div class="sub">${esc(care.join(" · "))}</div>` : ""}</div>
    <div class="cell"><div class="label">Visit date</div><div class="value">${esc(
      formatDate(data.visitDate)
    )}</div></div>
    <div class="cell"><div class="label">Issued on</div><div class="value">${esc(
      formatDate(data.issuedOn)
    )}</div></div>
  </div>
  <h2>Diagnosis</h2>
  <p class="prose">${esc(data.diagnosis)}</p>
  <h2>Medications</h2>
  <table><colgroup><col style="width:36%"><col style="width:20%"><col style="width:23%"><col style="width:21%"></colgroup><thead><tr><th>Medication</th><th>Dosage</th><th>Frequency</th><th>Duration</th></tr></thead><tbody>${rows}</tbody></table>
  ${
    data.notes
      ? `<div class="notes"><div class="label">Care notes</div><p class="prose">${esc(data.notes)}</p></div>`
      : ""
  }
  <footer><span><strong>MediCare Connect</strong></span><span>Prescription</span></footer>
</div></body></html>`;
}

// demo-scale backend: one render at a time, no queue
let busy = false;

async function renderPrescriptionPdf(data) {
  if (busy) throw new ApiError(503, "PDF generation is busy. Try again shortly.");
  busy = true;
  let browser;
  let timer;
  try {
    const html = buildHtml(data);
    const deadline = Date.now() + RENDER_DEADLINE;
    const remaining = () => {
      const left = deadline - Date.now();
      if (left <= 0) throw new ApiError(503, "PDF generation is unavailable. Try again shortly.");
      return left;
    };
    try {
      browser = await chromium.launch({
        chromiumSandbox: true,
        timeout: LAUNCH_TIMEOUT,
        args: ["--disable-service-worker", "--host-resolver-rules=MAP * ~NOTFOUND"],
      });
    } catch {
      throw new ApiError(503, "PDF generation is unavailable. Try again shortly.");
    }
    const timed = (work) =>
      Promise.race([
        work(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("render deadline exceeded")), remaining());
        }),
      ]);
    try {
      const buffer = await timed(async () => {
        const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: "block" });
        await context.route("**/*", (route) => route.abort());
        const page = await context.newPage();
        await page.setContent(html);
        await page.evaluate(() => document.fonts.ready);
        return page.pdf({
          preferCSSPageSize: true,
          printBackground: true,
          displayHeaderFooter: false,
          tagged: true,
        });
      });
      clearTimeout(timer);
      return buffer;
    } catch {
      throw new ApiError(503, "PDF generation is unavailable. Try again shortly.");
    }
  } finally {
    clearTimeout(timer);
    if (browser) await browser.close().catch(() => {});
    busy = false;
  }
}

module.exports = { renderPrescriptionPdf, buildHtml, formatDate, esc };
