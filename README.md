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
npm test               # node --test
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
- Doctors: `GET /doctors` (public, verified only, search/sort/pagination; admins may pass `verificationStatus=pending|verified|rejected` to read the verification queue), `GET /doctors/featured`, `GET /doctors/me` (owner, any status), `GET /doctors/:id`, `POST /doctors`, `PATCH /doctors/me`, `PATCH /doctors/:id/verify|reject|cancel-verification` (admin), `DELETE /doctors/:id`
- Appointments: `POST /appointments`, `GET /appointments/mine`, `GET /appointments` (admin), `GET /appointments/:id`, `PATCH /appointments/:id/reschedule|cancel|accept|reject|complete`
- Payments: `POST /payments/create-intent|confirm`, `POST /payments/webhook` (raw body, signature verified), `GET /payments/mine`, `GET /payments` (admin)
- Reviews: `GET /reviews/doctor/:doctorId` (public), `GET /reviews/mine`, `POST /reviews`, `PATCH|DELETE /reviews/:id`
- Prescriptions: `POST /prescriptions`, `PATCH /prescriptions/:id`, `GET /prescriptions/appointment/:appointmentId`, `GET /prescriptions/mine`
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
- Keep the process warm: a cold start on a free tier is what produces 504s, so point the platform's health check at `/health`.
