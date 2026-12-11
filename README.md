# CampusHub

CampusHub is a full-stack app for booking campus resources (study rooms, labs and equipment) by time slot. Students browse resources, book a time window and manage their bookings. The system blocks double bookings and enforces a simple reservation lifecycle.

The backend is Node.js, Express 5 and MongoDB (Mongoose) in strict TypeScript. The frontend is React 19, Vite and Tailwind. Both sides share one typed contract taken from [`docs/openapi.yaml`](docs/openapi.yaml).

## Live links

| | URL |
|---|---|
| Frontend app | https://campushub-s6td.onrender.com |
| API health check | https://campushub-s6td.onrender.com/api/v1/health |
| Screencast (5 min) | https://drive.google.com/file/d/1c6N7PAQME8gPRjone95ECWNTjWaWdpnB/view?usp=sharing |

The app runs on Render's free plan, so the first request after a quiet period can take about a minute while the service wakes up.

## Features

- Browse resources (`ROOM`, `EQUIPMENT`, `LAB`) with a type filter and book a time window.
- **No double booking.** A reservation that overlaps an active one on the same resource gets `409 DOUBLE_BOOKING`. Booking requests for one resource are handled one at a time, so two overlapping requests can't both succeed.
- **Reservation lifecycle:** `PENDING` → `CONFIRMED` or `CANCELLED`. Invalid transitions get `409`.
- **Strict date validation:** ISO 8601 date-times are range-checked, so Feb 30, `24:00` and bad UTC offsets are rejected instead of rolling over.
- **My Bookings** lists the signed-in user's active reservations, with cancel.
- **Auth:** every `/reservations` route needs a JWT, and users can only see and change their own bookings.

## Architecture

```
                 Browser
                    │
                    ▼
   ┌─────────────────────────────────────┐
   │ React client (client/)              │
   │ components → hooks → api/           │
   │            campushubApi.ts (axios)  │
   └─────────────────┬───────────────────┘
                     │  /api/v1  (JSON + Bearer JWT)
                     ▼
   ┌─────────────────────────────────────┐
   │ Express API (src/)                  │
   │ sanitize → routes → requireAuth     │
   │   → controllers → services → models │
   │ domain errors → errorHandler        │
   └─────────────────┬───────────────────┘
                     │  Mongoose
                     ▼
               MongoDB (Atlas in prod,
               Docker container locally)

shared/types.ts  ←  docs/openapi.yaml   (used by both client and API)
```

- **3-tier backend.** Routes only map paths to controllers. Controllers read the request, call a service and send the response, with no try/catch. All business logic lives in services, and only services use the Mongoose models.
- **One place for errors.** Services throw typed domain errors from `src/services/errors.ts`. `src/middleware/errorHandler.ts` maps them to `400`, `401`, `403`, `404` and `409`. Anything else becomes a generic `500`, and the real error is only logged.
- **Typed client.** `client/src/api/campushubApi.ts` is the only file that makes HTTP calls. Custom hooks in `client/src/hooks/` own loading and error state, and components only render.
- **One container in production.** The Docker image builds the API and the client. Express serves the built client from `CLIENT_DIST_DIR`, so the frontend and the API share one URL and need no CORS.

## API

Base URL `/api/v1`. Full spec in [`docs/openapi.yaml`](docs/openapi.yaml).

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | no | Health check and database status |
| GET | `/resources` | no | List resources, optional `?type=` filter |
| POST | `/auth/dev-token` | no | Demo sign-in, returns a JWT for a user id |
| POST | `/reservations` | yes | Create a reservation |
| GET | `/reservations/user/{userId}` | yes (own id) | List a user's reservations |
| PATCH | `/reservations/{id}/confirm` | yes (owner) | Confirm a reservation |
| PATCH | `/reservations/{id}/cancel` | yes (owner) | Cancel a reservation |

## Local setup

You need Docker. For option B you also need Node.js 24.

### Option A: Docker (whole app, closest to production)

```bash
cp .env-example .env          # then set JWT_SECRET to a long random string
docker compose up --build
```

Then open http://localhost:8080. This starts two containers: MongoDB and the app (API plus built frontend). Sample resources are seeded on the first start when the database is empty. Health check: http://localhost:8080/api/v1/health.

Stop it with `docker compose down`. Add `-v` to also delete the database volume.

### Option B: Node (for development, with hot reload)

```bash
docker compose up -d mongo    # only MongoDB, on localhost:27017
cp .env-example .env
npm install
npm run seed                  # sample resources
npm run dev                   # API on http://localhost:3000

# in a second terminal
cd client
cp .env-example .env
npm install
npm run dev                   # UI on http://localhost:5173
```

The Vite dev server forwards `/api` requests to the backend set in `client/.env` (`API_PROXY_TARGET`).

## Environment variables

Backend variables go in `.env` at the repo root (copy `.env-example`). `.env` is git-ignored, so secrets never go into the repo. In production they are set in the Render dashboard.

| Variable | Required | Example | What it does |
|---|---|---|---|
| `PORT` | yes | `3000` | Port the API listens on |
| `NODE_ENV` | yes | `development` | `development`, `test` or `production` |
| `MONGO_URI` | yes | `mongodb://localhost:27017/campushub` | MongoDB connection string. In production this is the Atlas URI |
| `JWT_SECRET` | yes | a long random string | Key used to sign and check JWTs. Never commit a real one |
| `ENABLE_DEMO_LOGIN` | no | `true` | Keeps `POST /auth/dev-token` on when `NODE_ENV=production`. The demo deploy needs it because there is no real login yet |
| `SEED_SAMPLE_DATA` | no | `true` | On startup, adds the sample resources if the collection is empty |
| `CLIENT_DIST_DIR` | no | `/app/client-dist` | Folder with the built React app. When set, Express serves it. The Docker image sets this already |

Client variable (`client/.env`, dev only):

| Variable | Example | What it does |
|---|---|---|
| `API_PROXY_TARGET` | `http://localhost:3000` | Where the Vite dev server forwards `/api` requests |

The app checks the required variables at startup and exits with a clear message if one is missing.

## Testing

```bash
npm test               # everything: Jest with coverage, then Playwright E2E
npm run test:unit      # Jest only (unit + Supertest integration, with coverage)
npm run test:e2e       # Playwright only
npm run lint
npm run typecheck
```

- **Unit and integration:** Jest for services and Supertest for HTTP routes, all against an in-memory MongoDB, so tests never touch a real database. They cover edge cases like back-to-back vs 1 ms overlaps, impossible dates, missing or wrongly typed fields, concurrent requests and auth failures.
- **Coverage gate:** at least 80% statements and branches for services and controllers, enforced in `jest.config.ts`.
- **E2E:** Playwright runs the scenarios in `e2e/scenarios/reservation.feature` in Chromium, Firefox and WebKit. It starts its own API on a seeded in-memory MongoDB plus the Vite dev server. Run `npx playwright install` once first.

## CI/CD

- **GitHub Actions** (`.github/workflows/ci.yml`) runs lint and the full `npm test` (Jest and Playwright) on every push and pull request to `main`.
- **Auto-heal job:** when tests fail on a pull request, a script sends the failure log, the PR diff and the related source files to Gemini, applies the returned patch to non-test files under `src/`, reruns lint and tests, and opens a fix PR only if both pass.
- **Deploy:** `render.yaml` is a Render Blueprint. Render builds the `Dockerfile` and uses `/api/v1/health` as its health check. The live service was created from the public repo URL, so a new version is deployed with **Manual Deploy** in the Render dashboard (connecting the repo through Render's GitHub app turns on auto-deploy for every push to `main`).

## Deploying your own copy

1. Create a free MongoDB Atlas cluster, add a database user, allow network access from `0.0.0.0/0` and copy the connection string.
2. In Render, choose **New > Blueprint** and pick this repo. Render reads `render.yaml`.
3. Paste the Atlas string as `MONGO_URI` when asked. `JWT_SECRET` is generated by Render.

## Security

Every `/reservations` route checks the JWT and that the caller owns the data. Request bodies and query strings are sanitized against NoSQL operator injection, and Mongoose `sanitizeFilter` is on. The full threat model and fixes are in [`docs/security-audit.md`](docs/security-audit.md).

Sign-in is still a demo: `POST /auth/dev-token` gives a token for any user id. It stays on in the deployed demo through `ENABLE_DEMO_LOGIN` and has to be replaced by a real login (campus SSO or passwords) before real use.

## Project docs

- [`docs/openapi.yaml`](docs/openapi.yaml): API contract
- [`docs/prompt-trajectory-report.md`](docs/prompt-trajectory-report.md): how the AI agent was steered across the project
- [`docs/security-audit.md`](docs/security-audit.md): threat model and security fixes
- [`CLAUDE.md`](CLAUDE.md): rules for AI agents working in this repo

## Tech stack

TypeScript (strict) · Node.js 24 · Express 5 · MongoDB / Mongoose · React 19 · Vite · Tailwind CSS · Axios · Jest · Supertest · Playwright · Docker · GitHub Actions · Render · MongoDB Atlas
