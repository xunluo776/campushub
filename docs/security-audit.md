# CampusHub Security Audit and Threat Model (Lab 10)

Date: 2026-11-30
Scope: the Express backend (`src/`), its dependencies, and the React client's dependencies.
Raw scanner output is in [security-scan-results.md](security-scan-results.md).

## How the audit was done

1. **Automated scans.** `npm audit` on the root and `client/`, and `eslint-plugin-security` added to the backend ESLint config.
2. **Agent-assisted static review**, one prompt per area from the lab:
   - "audit src/services/reservation.service.ts for nosql injection. check every value from req.body / req.params is type checked before it goes into a mongoose query"
   - "audit src/routes/reservation.routes.ts for idor. can a user cancel, confirm or read a reservation that isn't theirs?"
   - "analyze src/controllers/reservation.controller.ts for owasp top 10 issues, especially unhandled exceptions, parameter pollution and broken access control. give me a prioritized report"
3. **Manual check of every finding.** I wrote a failing test or tried the request myself before calling something a real issue, and dropped what didn't hold up.

## Threat model

CampusHub lets students book campus resources. The assets worth protecting are the reservations themselves (who holds which slot), each student's booking history, and the availability of the API.

| Entry point | Who can call it | Main threats |
| --- | --- | --- |
| `GET /resources` | anyone | query injection, parameter pollution |
| `POST /reservations` | students | booking in someone else's name, NoSQL injection in the body, mass assignment |
| `GET /reservations/user/:userId` | students | reading other students' bookings (IDOR) |
| `PATCH /reservations/:id/cancel`, `/confirm` | students | cancelling or confirming other students' bookings (IDOR) |
| all routes | anyone | error messages leaking internals, ReDoS, vulnerable dependencies |

The biggest problem going in was that the API had **no authentication at all**. The `userId` was just a value the client sent, so the server trusted whoever claimed to be anyone.

## Findings (most severe first)

| # | Finding | OWASP Top 10 (2021) | Severity | Status |
| --- | --- | --- | --- | --- |
| 1 | No authentication, anyone can cancel or confirm any reservation by id (IDOR) | A01 Broken Access Control, A07 Identification and Authentication Failures | Critical | Fixed |
| 2 | Any user's booking history can be read through `GET /reservations/user/:userId` (IDOR) | A01 Broken Access Control | High | Fixed |
| 3 | Bookings can be created in another student's name (`userId` in the body is trusted) | A01 Broken Access Control | High | Fixed |
| 4 | Vulnerable dependencies: cross-spawn (critical), mongoose (high), body-parser (high) | A06 Vulnerable and Outdated Components | High | Fixed |
| 5 | 500 responses send the raw internal error message to the client | A05 Security Misconfiguration | Medium | Fixed |
| 6 | NoSQL operator injection through the request body | A03 Injection | Medium (no working exploit found) | Hardened |
| 7 | HTTP parameter pollution in query strings | A03 Injection / A04 Insecure Design | Low | Hardened |
| 8 | ReDoS-prone date-time regex (flagged by ESLint) | A04 Insecure Design | Low | Fixed |
| 9 | Unhandled exceptions in controllers | A04 / A05 | None found | No change needed |
| 10 | `status` accepted on create (mass assignment) | A04 Insecure Design | Low | Accepted |

### 1. No authentication, IDOR on cancel and confirm (Critical)

`PATCH /reservations/:id/cancel` and `/confirm` only took an id. Reservation ids show up in API responses, so anyone who saw an id (or guessed one) could cancel another student's booking and take the slot. There was nothing to check against, because the API never knew who was calling.

**Fix:** new `src/middleware/auth.ts`. `requireAuth` needs an `Authorization: Bearer <jwt>` header. The token is checked with `jsonwebtoken` using HS256 only (so `alg: none` and other algorithms are rejected), a secret from the `JWT_SECRET` env variable, and a 1 hour expiry. The user id comes from the token's `sub` claim and is never taken from the request. `requireReservationOwner` then loads the reservation through the service layer and returns **403 FORBIDDEN** unless the token's user owns it. Missing, forged, expired or subject-less tokens get **401 UNAUTHORIZED**. New `UnauthorizedError` and `ForbiddenError` classes are mapped in `errorHandler.ts`, like the other domain errors.

**Verified by:** `src/routes/__tests__/security.routes.test.ts`. Another user's cancel gets 403 and the booking stays `PENDING`. The owner's cancel works. Each token attack (forged secret, `alg: none`, expired, no `sub`, wrong scheme, empty) gets 401.

### 2. IDOR on reading bookings (High)

`GET /reservations/user/:userId` returned the bookings of whatever user id was in the URL.

**Fix:** `requireAuth` + `requireSameUserParam`, so you can only list your own bookings (403 otherwise).

### 3. Booking in someone else's name (High)

`POST /reservations` stored whatever `userId` the body said, so a student could create bookings that show up as someone else's.

**Fix:** `requireAuth` + `requireSameUserInBody`. A string `userId` that doesn't match the token gets 403. A missing or non-string `userId` still gets the service's normal 400.

### 4. Vulnerable dependencies (High)

`npm audit` found cross-spawn (critical, command injection on Windows), mongoose 9.10 (high, including "connection-level sanitizeFilter not applied" and prototype pollution issues) and body-parser (high, DoS). The client also had the cross-spawn critical.

**Fix:** `npm audit fix` (no `--force`) in both projects. mongoose went to 9.13.1, body-parser to 2.4.0, and cross-spawn to 7.1.2. Both projects now show 0 high and 0 critical. The 18 moderate findings left are all inside Jest's dev-only toolchain, and npm only offers a breaking `--force` downgrade for them (details in the scan results).

### 5. Internal error messages leaked on 500 (Medium)

The central error handler sent `error.message` back for unexpected errors, so a database failure returned things like `{"code":"INTERNAL_ERROR","message":"database is down"}`. Messages like that can reveal database names, hosts or stack details. The React client already hid 5xx text from users, but anyone calling the API directly saw it.

**Fix:** the real error is only logged on the server. The client always gets `"Internal server error"`. The old route test that asserted the leaked message was updated to assert the generic one.

### 6. NoSQL injection (Medium, hardened)

Sending `{"userId": {"$ne": null}}` is the classic way to turn a Mongo filter into "match anything". I checked every value that reaches a Mongoose query in `reservation.service.ts` and `resource.service.ts`. They were all already type checked: `readString` only accepts strings, ids must pass `isObjectIdOrHexString`, and the query filters are built from checked values. So I couldn't find a working exploit. The protection depended on every future service remembering to do this, though, so I added two more layers:

- **`src/middleware/sanitize.ts`**, run on every request. It strips keys starting with `$`, keys with a `.`, and `__proto__` / `constructor` / `prototype` from the body at any depth, so operator objects and prototype pollution payloads never reach the services. `express-mongo-sanitize`, the lab's example, isn't used because it writes to `req.query`, which is read-only in Express 5 and breaks there.
- **`mongoose.set('sanitizeFilter', true)`** in `config/database.ts`. Mongoose then treats any `$` object in a filter as a plain value. The service's own operators (`$in`, `$lt`, `$gt` in the overlap check and the status update) are wrapped in `mongoose.trusted()` so they still work. This option was only applied reliably after the mongoose upgrade in finding 4.

**Verified by:** operator objects for `userId` and `resourceId` get 400 with nothing saved, a body with `$where` and `__proto__` doesn't pollute `Object.prototype`, and unit tests for `stripDangerousKeys` (`src/middleware/__tests__/sanitize.test.ts`).

### 7. HTTP parameter pollution (Low, hardened)

`?type=ROOM&type=LAB` makes Express hand the code an array instead of a string. The resource service already rejected that for `type` and `isAvailable`, but any new query parameter would have had the same problem.

**Fix:** `sanitize.ts` rejects with 400 any query parameter that is sent more than once, and any query key containing `$`, `.`, `[` or a prototype key (for example `?type[$ne]=ROOM`).

### 8. ReDoS-prone regex (Low)

ESLint's `detect-unsafe-regex` flagged the ISO 8601 regex in `reservation.service.ts` because of `(\.\d+)?`. In this exact pattern the risk was small, but a regex that runs on user input shouldn't have that shape.

**Fix:** the fraction is now at most 9 digits, written without a repeated group, and values over 35 characters are rejected before the regex runs. A test sends a 5000 digit fraction and gets a fast 400.

### 9. Unhandled exceptions (none found)

The controllers are async and have no try/catch on purpose. Express 5 forwards a rejected promise to the central `errorHandler`, which already maps domain errors to 4xx, malformed JSON to 400, and everything else to 500. The new auth middleware throws the same domain errors, so it goes through the same path. No change was needed beyond finding 5.

### 10. Mass assignment of `status` (Low, accepted)

`POST /reservations` accepts an optional `status` (the contract allows it), so a student can create a booking that is already `CONFIRMED`. Since the confirm route is owner-only, the owner could confirm it a second later anyway, so this gives no extra power right now. If confirming becomes a staff-only action later, `status` should be removed from the create body.

## Remaining risks and next steps

- **The dev token endpoint is a placeholder.** CampusHub still has no real login. `POST /auth/dev-token` signs a token for any `userId` so the client's "Signed in as" box and the tests keep working. It returns 404 when `NODE_ENV=production` unless `ENABLE_DEMO_LOGIN=true` is set. The class demo deploy on Render (Lab 12) sets that flag on purpose so the app can be used, which means anyone can get a token for any user id there. That's fine for sample data, but a real login (passwords or campus SSO) has to replace it before CampusHub holds real bookings.
- **No rate limiting.** Booking and token requests can be spammed. Something like `express-rate-limit` should be added.
- **No security headers.** `helmet` would add the usual headers (HSTS, `X-Content-Type-Options`, and so on). Not added in this lab, to keep the change small.
- **No token revocation.** Tokens live for 1 hour and can't be cancelled early. The client keeps the token in memory only, not in localStorage.
- **`JWT_SECRET` must be strong in production.** It comes from the environment and isn't committed (`.env-example` has a placeholder).
- **18 moderate dev-only advisories** in Jest's dependencies, to fix when Jest ships a normal update.

## Files changed

- `src/middleware/sanitize.ts` (new): body cleaning and query checks
- `src/middleware/auth.ts` (new): JWT check and owner checks
- `src/services/auth.service.ts`, `src/controllers/auth.controller.ts`, `src/routes/auth.routes.ts` (new): token sign/verify and the dev token route
- `src/services/errors.ts`, `src/middleware/errorHandler.ts`: 401/403 errors, generic 500 message
- `src/routes/reservation.routes.ts`: auth on all four reservation routes
- `src/services/reservation.service.ts`: `getReservationOwner`, safer regex, `trusted()` operators
- `src/config/database.ts`, `src/config/env.ts`, `.env-example`: `sanitizeFilter`, `JWT_SECRET`
- `docs/openapi.yaml`, `shared/types.ts`: bearer auth, 401/403 responses, `DevTokenResponse`
- `client/`: gets a token for the signed-in user and sends it (`useAuthToken`, `campushubApi.ts`, `App.tsx`)
- `eslint.config.mjs`: security plugin
- `package.json` / lockfiles: `jsonwebtoken`, `eslint-plugin-security`, `npm audit fix` upgrades
- Tests: `src/routes/__tests__/security.routes.test.ts` (new), `src/middleware/__tests__/sanitize.test.ts` (new), route tests updated to send tokens; the Lab 9 E2E spec sends tokens too

## Verification

- `npm test`: 166 passed (135 before, plus 31 new security tests). Coverage on services and controllers: 100% statements, 99% branches.
- `npx playwright test` (Lab 9 E2E): 6/6 passed in Chromium, Firefox and WebKit with auth on.
- `npm run lint` with security rules: 0 problems.
- `npm audit --audit-level=high`: passes. 0 high, 0 critical in both projects.
