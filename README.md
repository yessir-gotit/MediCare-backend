# MediCare Connect — Backend (A10_CAT-016)

REST API for MediCare Connect, a hospital appointment system with 3 roles: **patient**, **doctor**, **admin**.

Built with Node.js + Express + MongoDB (Mongoose), JWT auth, and Stripe (test mode).

## Features

- Email/password + Google login, backend-minted JWT, role-based authorization
- Doctor profiles with partial-match search on name and specialization, specialization filter, sort (fee / experience / rating), pagination, and admin verification queue
- Appointment lifecycle: book (slot + day validated, double-booking blocked at app and DB level) → accept/reject → complete → reschedule/cancel
- Stripe payments in BDT: create-intent, confirm, signature-verified webhook, server-side fee check, idempotent recording
- Reviews (completed + paid appointments only) with automatic doctor rating recalc
- Prescriptions: one per appointment, owner-doctor only
- Admin: user management (suspend / activate / delete), all appointments, all payments, analytics stats
- Public + admin stats endpoints for home page and Recharts dashboards
- Hardening: helmet, CORS with credentials, rate limits on auth + payments, zod validation, centralized error shape, no password hashes in responses

## Tech Stack

Express 5, Mongoose 9, jsonwebtoken, bcryptjs, Stripe, zod, helmet, cors, cookie-parser, morgan, express-rate-limit. Dev/test: nodemon, mongodb-memory-server.

## Getting Started

```bash
cd backend
npm install
cp .env.example .env   # fill in values
npm run seed:admin     # create the admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run seed:demo      # optional: 12 verified doctors, 3 patients, reviews, sample bookings
npm run dev            # or npm start
npm test               # node --test (needs Chromium + Poppler for the PDF tests)
```

No MongoDB to hand? `npm run dev:memory` boots an in-memory MongoDB, seeds it, and starts the API against it.

Health check: `GET /health`. API base: `/api/v1`.

### Demo Accounts

Seeded by `npm run seed:admin` + `npm run seed:demo`; every password is `Demo@123`.

| Role | Email |
|---|---|
| Admin | `admin@medicare.demo` (from `ADMIN_EMAIL`) |
| Doctor | `ayesha.rahman@medicare.demo` |
| Patient | `patient@medicare.demo` |

### Prescription PDF downloads

`GET /api/v1/prescriptions/:id/pdf` renders the saved prescription as an A4 PDF on the server and streams it back. It is patient-only and bearer-authenticated like every other API call: the query is scoped to `{ _id, patientId: req.user._id }`, so another patient's ID and a nonexistent ID both return the same `404` and nothing is rendered. The response carries `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="prescription-<id>.pdf"` and `Cache-Control: private, no-store`. No PDF is stored or served from a public URL, and no token ever appears in a URL.

Rendering uses Playwright's Chromium headless shell (`playwright` is a runtime dependency, pinned to the version whose browser revision is installed):

```bash
npm --prefix backend install
(cd backend && npx playwright install --with-deps --only-shell chromium)   # system deps need root
(cd backend && node -e 'const {chromium}=require("playwright"); (async()=>{const b=await chromium.launch({chromiumSandbox:true});try{const p=await b.newPage();await p.setContent("<h1>ok</h1>");if(!(await p.pdf()).subarray(0,5).equals(Buffer.from("%PDF-")))throw Error("not a PDF");console.log("PDF runtime OK")}finally{await b.close()}})()')
```

On a machine where you have root (local Debian/Ubuntu, CI), the `--with-deps` line above is the whole setup.

**Deployment uses Docker instead.** `--with-deps` shells out to `apt-get` through `sudo`/`su`, so it fails anywhere the build user cannot escalate — Render's native runtime does exactly that, aborting with `Password: su: Authentication failure` before any app code runs. `Dockerfile` bases the service on `mcr.microsoft.com/playwright:v<the playwright version>-noble`, which already contains Node, the matching Chromium headless shell and every system library, so the build installs no browser and needs no root:

```bash
cd backend
docker build -t medicare-backend .
docker run --rm -p 10000:10000 --env-file .env medicare-backend
curl -s localhost:10000/health
```

The image ends with `USER pwuser` on purpose: Chromium refuses to run as root and the renderer launches it sandboxed. Keep the image tag and `dependencies.playwright` in `package.json` on the same version — the image only ships the browser revision that its own Playwright release asks for.

Chromium runs as a non-root user with the sandbox enabled — do not substitute `--no-sandbox`. It is launched per render with a 10s launch timeout, page JavaScript off, service workers blocked, and every network request aborted, so the document can only use its inlined HTML, CSS and fonts. One render runs per process; a second concurrent request gets `503 {"message":"PDF generation is busy. Try again shortly."}` and can be retried. If Chromium is missing, cannot sandbox, or exceeds the 20s render deadline, the endpoint returns a generic `503` and logs nothing about the clinical content. Fonts (Source Serif 4, Geist, Noto Sans Bengali) and their OFL notices live in `src/prescription-fonts/`.

The PDF tests need Poppler (`pdfinfo`, `pdffonts`, `pdftotext`, `pdftoppm`): `apt-get install poppler-utils`. Then `npm test` runs them, or just `node --test src/utils/prescriptionPdf.test.js`.

## Environment Variables

| Var | Purpose |
|---|---|
| `PORT` | Server port (default 5000) |
| `MONGODB_URI` | MongoDB Atlas connection string (required) |
| `CLIENT_URL` | Production frontend origin for CORS (required) |
| `JWT_SECRET` | Secret for signing backend JWTs (required) |
| `JWT_EXPIRES_IN` | Token lifetime, e.g. `7d` (default `7d`) |
| `GOOGLE_CLIENT_ID` | Google OAuth web client ID; required for `POST /auth/google` |
| `STRIPE_SECRET_KEY` | Stripe test secret key; fees are charged in BDT |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (only needed if you register the webhook) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Used by `npm run seed:admin` |

## Auth and JWT (Challenge 3)

1. Client calls `POST /api/v1/auth/register`, `/login`, or `/google` and receives `{ token, user }`.
2. Client stores the JWT (localStorage or cookie) and sends it as `Authorization: Bearer <token>` on every API call.
3. `middlewares/auth.js` verifies the token with `JWT_SECRET`, loads the user, and rejects suspended accounts.
4. `middlewares/role.js` (`authorize(...)`) enforces role access: patients book and review, doctors manage their own appointments and prescriptions, admins verify doctors and manage users.
5. `GET /api/v1/auth/me` revalidates the token on page reload so private routes survive refresh.

JWT payload: `{ id, email, role }`.

There is no Firebase in this build. Google login uses Google Identity Services' OAuth 2.0 token model, which allows a custom-styled button: the browser opens Google's popup and gets an access token, then `POST /auth/google` validates that token against Google's `tokeninfo` endpoint — including `aud === GOOGLE_CLIENT_ID` and a verified email — before minting a backend JWT. No client secret is involved.

## API Routes (v1)

- Auth: `POST /auth/register|login|google`, `GET /auth/me`
- Users: `GET /users` (admin, filters), `GET|PATCH /users/:id` (self or admin), `PATCH /users/:id/suspend|activate`, `DELETE /users/:id` (admin)
- Doctors: `GET /doctors` (public, verified only, search/sort/pagination; admins may pass `verificationStatus=pending|verified|rejected` to read the verification queue and receive the credential fields), `GET /doctors/featured`, `GET /doctors/me` (owner, any status), `GET /doctors/:id`, `POST /doctors`, `PATCH /doctors/me`, `PATCH /doctors/:id/verify|reject|cancel-verification` (admin, accepts an optional `{ note }` stored as `verificationNote`), `DELETE /doctors/:id`
  - Credential fields (`licenseNumber`, `licenseDocumentUrl`, `verificationNote`, `verifiedBy`, `verifiedAt`) are stripped from every public and patient-facing response; only the admin and the owning doctor see them.
  - A doctor account cannot be registered without a `licenseNumber`, so the verification queue always has something to review. Documents upload browser-to-Cloudinary with an unsigned preset; the backend stores only the URL.
- Appointments: `POST /appointments`, `GET /appointments/mine`, `GET /appointments` (admin), `GET /appointments/:id`, `PATCH /appointments/:id/reschedule|cancel|accept|reject|complete`
- Payments: `POST /payments/create-intent|confirm`, `POST /payments/webhook` (raw body, signature verified), `GET /payments/mine`, `GET /payments` (admin)
- Reviews: `GET /reviews/doctor/:doctorId` (public), `GET /reviews/mine`, `POST /reviews`, `PATCH|DELETE /reviews/:id`
- Prescriptions: `POST /prescriptions` (the publish action), `PATCH /prescriptions/:id`, `GET /prescriptions/appointment/:appointmentId`, `GET /prescriptions/mine`, `GET /prescriptions/:id/pdf` (patient only)
- Stats: `GET /stats/public`, `GET /stats/admin` (admin)

Validation errors return `400 { success: false, message }`. Auth failures return `401`, forbidden `403`, missing `404`.

## Challenge Mapping

| Challenge | Where |
|---|---|
| 1 — Advanced doctor search | `controllers/doctors.controller.js`: a case-insensitive escaped regex over `doctorName` and `specialization`, so partial terms like `neuro` match (MongoDB's `$text` is whole-word only and cannot sit inside `$or`) |
| 2 — Sorting | Same file, `buildSort()`: `sortBy=fee\|experience\|rating` with `order=asc\|desc` |
| 3 — JWT verification | `middlewares/auth.js` (verify + load + reject suspended) and `middlewares/role.js` (`authorize(...)`), documented above |
| 4 — Pagination | `page` + `limit` with a `{ page, limit, total, pages }` envelope on doctors, appointments, reviews, payments, and users |

## Deployment Notes

- Set `CLIENT_URL` to the exact production frontend URL; CORS allows it plus localhost with credentials.
- Payments complete through `POST /payments/confirm`, which the client calls after `stripe.confirmPayment`. The webhook is a safety net for charges that succeed without it: registering `/api/v1/payments/webhook` in the Stripe dashboard and setting `STRIPE_WEBHOOK_SECRET` is optional, and an unsigned or badly signed delivery is rejected with `400`.
- Run `npm run seed:admin` once, then `npm run seed:demo` if you want browsable content.
- `GET /health` is the platform health check.
- The deployable artifact is the Docker image (`Dockerfile`); Render should run it with the Docker runtime, no build or start command, port from `PORT` (default `10000`). See the root `DEPLOY.md`.
- Do not add `playwright install` or `apt-get` to the image build — the base image already has both, and that command is exactly what breaks a rootless build.
- Sandbox caveat: a container host that cannot pass Docker a seccomp profile (Render cannot) may refuse Chromium's sandbox. The endpoint then answers `503` while everything else works. Turning the sandbox off is a deliberate code change, not a workaround to apply silently.
- Keep the process warm: a cold start on a free tier is what produces 504s, so point the platform's health check at `/health`. Optionally add a free UptimeRobot monitor (Type: HTTPS, every 10 minutes) hitting `https://<backend>.onrender.com/health` — enough to keep Render's free service awake without tripping anti-abuse limits.
