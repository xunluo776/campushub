# Prompt Trajectory Report

This report looks back at how `CLAUDE.md` steered the coding agent while CampusHub was built, from Lab 1 to Lab 12. It covers how the rules changed, two features where I had to steer the agent out of a bad result, and a short reflection.

## 1. Context Rules Evolution

### Lab 1 version

The first `CLAUDE.md` (commit `7667187`, 106 lines) was written before any feature code existed. It had five sections:

1. **Tech stack.** A list of allowed packages (express, mongoose, dotenv, plus TypeScript and lint tooling), TypeScript pinned to `^5.9` because `ts-node` can't load 7.x, no `.js` files under `src/`, and no second framework or raw MongoDB driver.
2. **Architectural boundaries.** routes → controllers → services → models, with only services allowed to use models.
3. **Coding standards.** `strict` mode, no `any`, a central error handler, and no hardcoded secrets.
4. **Git.** One-line commit messages, no trailers.
5. **Working rules.** Keep changes scoped and say so when a request conflicts with the rules.

It also described CampusHub as a "multi-tenant" backend with tenant scoping in every query. That was never built, and the line was later removed so the agent would stop planning for it.

### Final version

The final file (111 lines) is about the same length but covers much more, because most of the generic text from Lab 1 was cut in the Lab 6 cleanup and replaced by rules that came out of real failures. Its sections are Context, Layout, Backend rules, Frontend rules, Both sides, Backend tests and Git.

### Key rule additions and the failure each one prevents

| Lab | Rule added | Why it was needed |
|---|---|---|
| 3 | Services throw the classes in `services/errors.ts`; controllers never pick status codes themselves | Gives every layer one job, so status codes are never decided inside business logic |
| 4 | `NotFoundError` and `StatusTransitionError` added, with 404 / 409 mapping | The agent forced "not found" into `ValidationError` (400) because the file only listed two error types (see section 2.1) |
| 5 | Frontend section: functional components, one typed API file, `isLoading`/`error` with loading ended in `finally`, exact 409 message, `datetime-local` converted with `toISOString()`, Tailwind only | Without written rules the generated components had no shared pattern, and a failed request could leave a spinner running or show nothing |
| 6 | Follow `.ignore` and work from source only | Searches were pulling in `node_modules`, lockfiles and `dist/`, which wasted context on files the agent should never edit |
| 6 | Contract types live only in `shared/types.ts`; data fetching lives in `hooks/`; `errorHandler.ts` is the only place that maps errors; controllers have no try/catch | The Lab 6 audit found the same interfaces defined on both sides and a copy of the same try/catch in every controller |
| 7 | Backend tests section: test like an adversary, never loosen an assertion to make it pass, keep `runtimeAdapters: { os }` in `setup.ts` | Left alone, the agent wrote happy-path tests, and a failing test could be "fixed" by changing the expected value. The in-memory MongoDB also can't connect from Jest without `runtimeAdapters`, so the rule stops it from being removed as unused |
| 10 | Security bullet: `requireAuth` plus owner check on every `/reservations` route, user id from the JWT only, Mongo operators wrapped in `mongoose.trusted()` | After `sanitizeFilter` was turned on, the agent's own `$in`/`$lt`/`$gt` queries silently stopped matching anything |
| 12 | `npm test` runs Jest with coverage and then Playwright | So the agent doesn't report "tests pass" after running only half the suite |

The general trend is that the rules moved from "what tools are allowed" to "what went wrong last time". Lab 1 tried to predict problems. Every rule added later is a failure that already happened once, written down so it can't happen again.

## 2. Steering Efficiency Analysis

### 2.1 Reservation conflict and status logic (Lab 4)

**How effective the first prompt was.** Not very. I asked in one short prompt for cancel, a resource filter, a user bookings list and double booking prevention. The agent built all four and the double booking check worked, but cancel was unsafe. The service just ran `findByIdAndUpdate` to set `CANCELLED` without checking the current status, so cancelling twice returned 200 both times. A missing reservation id returned 400 and there was no way to confirm a reservation at all.

**Hallucinations and failure loops.** The worst part was that the agent said everything passed. Its smoke test only covered the happy path, and it wrote a comment calling the double cancel a "no-op" as if that was on purpose. The 400 for a missing id came from the rules file itself: Lab 3 `CLAUDE.md` only listed `ValidationError` and `DoubleBookingError`, so the agent bent "not found" to fit an existing class instead of adding a new one. In other words, the context file was steering it the wrong way.

**How I corrected it without writing code.** I sent one short prompt with the actual state rules: only `PENDING` or `CONFIRMED` can be cancelled, only `PENDING` can be confirmed, add a confirm endpoint, bad id 400, not found 404, wrong status 409, and new error classes in `services/errors.ts`. The agent moved the allowed statuses into the update query, so an already cancelled reservation doesn't match and the request gets 409, then it looks the id up to tell 404 apart from 409. I checked every case with curl myself instead of trusting its report (cancel twice gave 200 then 409, unknown id 404, rebooking a cancelled slot 201). Then I updated `CLAUDE.md` with the two new error classes so later prompts would start from the right list. The full log is in [`lab4-steering-log.md`](lab4-steering-log.md).

### 2.2 Playwright E2E setup (Lab 9)

**How effective the first prompt was.** Better than Lab 4, mainly because I gave the agent a Gherkin feature file first (`e2e/scenarios/reservation.feature`) and asked it to turn each Given/When/Then line into a `test.step`. That gave it a fixed target. The launcher it wrote (`e2e/start-api.ts`, an Express API on a seeded in-memory MongoDB) worked on the first try.

**Hallucinations and failure loops.** Two problems came up.

1. The specs used role-based locators like `getByRole('region', { name: 'My Bookings' })` and `getByRole('article', { name: 'Study Room 302' })`, which is what Playwright recommends. The agent wrote them as if those roles already existed in the UI, but the components were plain `<section>` and `<div>` elements with no accessible names, so the locators found nothing and the tests timed out. The agent had assumed markup that wasn't there.
2. The first config ran tests with `fullyParallel: true` across Chromium, Firefox and WebKit. All three browsers shared one seeded database and booked the same time slots, so tests randomly got 409 `DOUBLE_BOOKING` from each other. The obvious "fix" was to add retries or loosen the assertions, which would hide the problem instead of solving it.

**How I corrected it without writing code.** For the locators, I told the agent not to switch to CSS or text selectors and to fix the components instead, since a missing accessible name is a real accessibility bug. It added `aria-labelledby` to the sections, an article role with a name to each resource card, and `aria-pressed` on the filter buttons. For the flaky runs, I made it explain why the failures were 409s instead of adding retries. Once the shared slots were clear, it set `workers: 1`, gave each test its own user id and made `afterEach` cancel that test's bookings. Retries stayed at 0. After that the suite passed 6/6 in all three browsers. Part of the steering was simply running `npx playwright test` myself and reading the actual failure output instead of the agent's summary of it.

## 3. Agentic SDLC Reflection

At the start of the semester I thought of the agent as a fast typist. I would describe a function, it would write it, and my job was to read the code line by line and fix whatever was wrong. That stopped working once the project had a backend, a frontend, a database and tests that all had to agree. The bugs that mattered were not syntax errors anyway. They were things like a cancel route that never checked the current status, or a test that passed because the agent had loosened the assertion.

Over the labs my work moved into three places. The first was the context file. When the agent made the same kind of mistake twice, I wrote a rule for it in `CLAUDE.md`. The second was the spec. The OpenAPI contract, the shared types and the Gherkin scenarios gave the agent something exact to build against, and they gave me something exact to check against. The third was verification. I learned not to trust "all tests pass" from the agent. I ran curl, Jest and Playwright myself and read the real output.

The hardest part was not getting code written. It was deciding what correct meant before asking for it. When my prompt was vague, the agent filled the gaps with guesses that looked reasonable and were wrong. When I gave it the state rules, the error mapping or the scenario first, the result was usually right on the first or second try.

So by the end I was mostly doing architecture and review. I decided the layers, wrote the rules, defined the contracts and audited the results, and the agent wrote nearly all of the syntax. I still need to understand the code, maybe more than before, because now I am the one who has to catch what is wrong with it.
