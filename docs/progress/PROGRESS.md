# LeadPilot AI: implementation progress

Curated record of what has been built, decided and verified. Maintained by the
`project-tracker` subagent (`.claude/agents/project-tracker.md`). The raw,
automatic history is in `activity-log.md` (local, gitignored).

Last updated: 2026-12-20

## Phase status

Plan: `C:\Users\ACER\.claude\plans\clever-noodling-finch.md`.

| Phase                    | Scope                                                                         | Status                                                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline                 | Pre-existing backend core committed                                           | ✅ Done (`703761f`)                                                                                                                                     |
| A. Foundation            | Seed, `.env.example`, page auth proxy, CSRF check                             | ✅ Merged to `main` (`ab4b7e1`); seed verified during B1                                                                                                |
| B1. API routes (part 1)  | Auth, health, profiles, recipients, runs, jobs, leads                         | ✅ Merged to `main` (`0bed021`); Turbopack build verified on main                                                                                       |
| B2. API routes (part 2)  | Notifications, integrations, dashboard, exports, audit, n8n, webhook          | ✅ Merged to `main` (`41e8d95`); Turbopack build verified on main                                                                                       |
| C1. UI (part 1)          | Design system, app shell, login, Dashboard, Run Agent                         | ✅ Merged to `main` (`71a0b50`); Turbopack build verified on main                                                                                       |
| C2. UI (part 2)          | Search History and run detail, Qualified Leads, All Jobs                      | ✅ Merged to `main` (`d742e0a`); Turbopack build verified on main                                                                                       |
| C3a. UI (part 3a)        | Search Profiles list, editor, version history                                 | ✅ Merged to `main` (fast-forward, `e650286` + docs `a82ddab`)                                                                                          |
| C3b. UI (part 3b)        | Notifications, Integrations, Settings (incl. change password), Audit Logs     | ✅ Merged to `main` (fast-forward `a82ddab` → `727c19b`, 2026-10-15); `d18e5f8` + docs `3730daf`                                                        |
| D. n8n                   | Run workflow calling the app's internal step API, lease-safe `/fail`          | ✅ Merged to `main` (same fast-forward); `9cf72ad`                                                                                                      |
| E. Infrastructure        | Dockerfile, docker-compose, Caddy, backups                                    | ✅ Merged to `main` (same fast-forward); `62d69cc` + `7e34456`                                                                                          |
| F. Tests                 | Integration and e2e suites, 17 acceptance scenarios                           | ✅ Merged to `main` (same fast-forward); `b806b52` + docs `727c19b`                                                                                     |
| G. Docs and final review | README, `docs/*.md`, full verification                                        | ✅ On `main` (`9b7b102` + PROGRESS `f492a9b`)                                                                                                           |
| H. Upwork sync           | Upwork sync via Claude + Upwork MCP, import API, e-mail alerts                | ✅ On `main` (`main` is at `fe3500c`, which contains `05b064a`); e2e 19/19 and build passed                                                             |
| Cloudflare Tunnel        | `docker-compose.cloudflare.yml`, `deploy/Caddyfile.cloudflare`                | ✅ On `main` (`ae68cdf`, 2026-11-11); no real tunnel yet                                                                                                |
| WhatsApp removal         | E-mail is the only alert channel                                              | ✅ On `main` (`7ad2c19`, 2026-11-14); all checks pass, e2e 19/19                                                                                        |
| CI/CD                    | GitHub Actions checks + auto-deploy over Cloudflare Tunnel                    | 🟡 `a6f76ba` + review fixes `b3191c0` on `ci-cd` (2026-11-14), not pushed or merged; never run on GitHub                                                |
| Production data          | First search profile created in production (no code change)                   | ✅ 2026-11-17; hourly sync for it not yet verified                                                                                                      |
| Codebase cleanup         | Dead-code removal, worktree and branch housekeeping                           | 🟡 `0e7b6cd` on `chore/codebase-cleanup` (2026-11-17), not pushed or merged; all checks pass                                                            |
| Rich job data            | `clients` table, posting details, AI prompt v2, client card on job page       | 🟡 `bfaae80` on `feat/rich-job-data` (2026-11-17, from cleanup branch), not pushed or merged; e2e not run                                               |
| Sync windows + schedule  | Per-profile scan windows, no re-scanning, 1/2/4 h schedule panel in UI        | 🟡 `6b8845b` on `feat/sync-schedule` (2026-11-19, from rich-data branch), not pushed or merged; e2e not run                                             |
| Scheduler + active       | App-wide sync scheduler, one active profile per user (replaces default)       | 🟡 `6e0f0d5` on `feat/scheduler-active-profile` (2026-11-21), not pushed or merged; e2e not run                                                         |
| Hunting checklist rules  | Competition and hire-rate hard rules, priority-country score bonus            | 🟡 `44d1079` on `feat/hunting-rules` (2026-11-21), not pushed or merged; e2e not run                                                                    |
| Cleanup Phase A          | Remove n8n, self-hosting, Upwork API stub, PC sync, WhatsApp; fakes test-only | 🟡 `bf21b44`..`6c96f4c` on `chore/cleanup-and-review` (2026-11-21, from hunting-rules), not pushed or merged                                            |
| Cleanup Phase B          | Area-by-area review fixes (areas 1-8)                                         | 🟡 `13da365`..`2d499af` on `chore/cleanup-and-review` (2026-11-21), not pushed or merged; all checks pass                                               |
| Soft-rule search filters | Upwork search drops budget min and verified payment when soft rules are on    | ✅ On `main` (`e1c1425`, merge `2f01700`, 2026-11-29); deploy not confirmed                                                                             |
| Company Leads contacts   | Apollo people search + reveal, do-not-contact list, Contacts Excel sheet      | ✅ On `main` (`1f896e9`, merge `6aa7f46`, 2026-11-29); all checks pass; deploy not confirmed                                                            |
| Production data (2)      | Four more search profiles (inactive, for Fetch jobs), no code change          | ✅ 2026-11-29; created; Fetch jobs smoke test passed on Full Stack after `b667a94` deploy (run `8345cdad`)                                              |
| Job page + profiles UI   | Remove Rule checks panel from job page; right-align profile actions           | ✅ On `main` (`9fcaa30`, `37f180d`, merge `dda55eb`, 2026-12-01); pushed; deploy not confirmed                                                          |
| Local testing removal    | All tests, Vitest, Playwright, local Postgres, seed; CI without tests         | ✅ On `main` (`a3c99d5`, merge `933d999`, 2026-11-30); deploy not confirmed                                                                             |
| Test-hook leftovers      | `isMock` flags, MOCK state in TS, NODE_ENV "test", mock job-link host         | ✅ On `main` (`61b1487`, merge `f3ba4f9`, 2026-12-01); pushed; all checks pass; deploy not confirmed                                                    |
| UI cleanup               | Simpler Dashboard, Leads, job, profile editor and history pages; password eye | ✅ On `main` (`7773b09`, merge `2b23ef7`, 2026-12-01); pushed; all checks pass; deployed via `8ff1fff` (2026-12-01 15:34 UTC); live-site check not done |
| Run page duration        | Run page header no longer shows "took X"                                      | ✅ On `main` (`34881d4`, merge `ee07ef9`, 2026-12-01); pushed; deploy not confirmed                                                                     |
| Rule-based assessment    | Lead assessment from stored rule results for jobs the AI did not score        | ✅ On `main` (`0cf8ba2`, merge `7406bdf`, 2026-12-01); pushed; all checks pass; deploy not confirmed                                                    |
| Proposal Studio          | RAG drafts (proposal, cold e-mail, DM) from past projects; pgvector on Neon   | 🟡 Deployed 2026-12-20 (merge `587fbc4`); migration `0012` applied on Neon; live OpenAI embedding/draft calls not yet exercised                         |

## Baseline (pre-existing work, committed 2026-10-11 as `703761f`)

Existed before this tracking started. Commit authorship of that earlier work: needs developer confirmation.

- Database: Drizzle schema with 15 tables (`src/lib/database/schema.ts`), migrations `0000_init.sql`
  and `0001_immutability_guards.sql` (profile versions append-only; run configuration snapshot frozen).
- Libraries: env validation (`src/lib/configuration/env.ts`), route wrappers `userRoute` / `internalRoute` /
  `publicRoute` (`src/lib/http/api.ts`), sessions (HMAC-hashed tokens) and argon2 passwords (`src/lib/auth/`),
  HMAC, rate limit, sanitize, URL and CSV helpers (`src/lib/security/`).
- Modules: profiles (CRUD, versions, optimistic lock), run engine (7 idempotent steps with leases,
  in-process and n8n executors), qualification (hard filters, keywords, scoring, eligibility, ranking),
  AI (OpenAI and mock evaluators, prompt v1), notifications (WhatsApp Cloud and mock, claim→send→record),
  job queries, job sources (mock provider; Upwork provider intentionally returns NOT_AUTHORIZED).
- Tests: 51 unit tests.

## Housekeeping (`8ae1a20`)

- `.gitattributes` forces LF line endings (Windows checkouts were producing CRLF, which Prettier rejects).
- Prettier applied to 40 existing files: line wrapping only, no behavior change.

## Phase A: Foundation (`ab4b7e1`, merged to `main` 2026-10-11)

### Decisions (grilled with the developer and accepted, 2026-10-11)

1. Baseline commit on `main`, then work on a worktree branch.
2. Seed admin from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`; refuses passwords under 12 characters; argon2.
3. Seed is idempotent: never resets a password, never overwrites an edited profile.
4. Seeded WhatsApp recipient has opt-in **unconfirmed**; WhatsApp stays disabled on the profile until
   the operator confirms opt-in. Reason: WhatsApp policy requires real opt-in.
5. Required-skill match mode `ANY`. Reason: `ALL` would reject almost every real job; the AI
   skill-alignment weight (35%) judges match strength.
6. Page auth via `src/proxy.ts` (Next 16 replaced `middleware`): cookie-presence check only;
   real session validation stays server-side.
7. CSRF: state-changing user API requests need `Origin` equal to `APP_BASE_URL`; a missing Origin
   is rejected. n8n internal and webhook routes are exempt (signature-verified).
8. Seed verified against Postgres only when Docker is available.

### Implemented

- `.env.example`: every variable read by `env.ts` plus `SEED_*`, placeholders only.
- `database/seeds/seed.ts`: admin, optional recipient, "Web & Zoho Development" profile created through
  `createProfile()` with `defaultProfileConfig()` (writes version 1 and an audit row).
- `src/proxy.ts` and `src/lib/auth/login-redirect.ts`: redirect to `/login?next=…`, open-redirect-safe.
- `src/lib/security/origin.ts`, wired into `userRoute` (`src/lib/http/api.ts`).
- `src/lib/auth/cookie.ts`: cookie name in a dependency-free module, so the proxy does not load the database layer.
- Tests: `tests/unit/origin.test.ts`, `tests/unit/login-redirect.test.ts` (30 new).

### Verification (actual results)

| Check                            | Result                                            |
| -------------------------------- | ------------------------------------------------- |
| Prettier, ESLint, `tsc --noEmit` | ✅ clean                                          |
| Unit tests                       | ✅ 81/81 (also on `main` after merge)             |
| `npm audit --omit=dev`           | ✅ 0 vulnerabilities                              |
| `next build`                     | ❌ expected: no `src/app` until Phase C           |
| Seed against Postgres            | ✅ Verified during B1 (see Phase B1 verification) |

### Open items

- ~~Run the seed against Postgres~~: done in B1, run twice, idempotent.
- ~~Login route must check Origin~~: done in B1 (`assertSameOrigin`).
- Dev-only `npm audit`: 9 findings (5 high, 4 moderate) in `braces` and an old `esbuild` used by
  `drizzle-kit`; not in production code; the only fix offered is `--force` (breaking). Still 9 dev-only findings in
  Phase G (now attributed to the `eslint-config-next` and `drizzle-kit` chains), 0 in production dependencies; not
  fixed, documented in `docs/security.md`.
- `.claude/skills/*` are directory links to `.agents/skills/*` and both are committed, so
  `git status` shows 4 phantom modifications. The content is identical.

## Phase B: API routes, grilled decisions (accepted by the developer, 2026-10-11)

1. Split into B1 (auth, health, profiles, recipients, runs and progress, jobs and leads) and B2
   (notifications list/retry/test, integrations, dashboard, exports, audit, internal n8n, WhatsApp
   webhook), each reviewed and merged separately.
2. Routes are verified with integration tests against a real Postgres in Docker.
3. Uncertain WhatsApp sends (B2): every send is tagged with our notification id in
   `biz_opaque_callback_data` (confirmed in Meta's status-webhook reference), so status webhooks can
   resolve UNCERTAIN; manual retry of an UNCERTAIN send only after 15 minutes with no webhook and an
   explicit, audited operator confirmation; FAILED_RETRYABLE keeps automatic backoff.
4. Login: email and password, one generic "Invalid email or password", timing equaliser, rate limit
   per IP and per e-mail (10 per 15 minutes), Origin check, no public sign-up.
5. Run progress: `GET /api/runs/:id/events` polled about every 2 seconds.
6. CSV exports (B2) capped at 10,000 rows with `X-Export-Truncated: true`.
7. `GET /api/health` is public and returns only `{ status, database }`.

Defaults stated without objection: Postgres 16 in `docker-compose.yml` bound to `127.0.0.1`, a separate
`leadpilot_test` database, and host port 55432 (something already listens on 5432 on the developer's machine).

## Phase B1 (`5c37353`, merged to `main` as `0bed021`)

### Implemented

- 23 API routes under `src/app/api/`: `auth/{login,logout,me}`, `health`, `profiles` (+ `[id]`,
  `duplicate`, `archive`, `restore`, `default`, `versions`), `recipients` (+ `[id]`), `runs` (+ `[id]`,
  `cancel`, `resume`, `events`, `jobs`), `jobs` (+ `[id]`), `leads` (+ `[id]`). Handlers only validate
  input and call existing services.
- `src/modules/auth/service.ts`: login and logout.
- `assertSameOrigin()` in `src/lib/http/api.ts`, used by `userRoute`, login and logout.
- `docker-compose.yml` and `database/docker/init/01-create-test-database.sql`.
- `.env.example`: `POSTGRES_*` and `TEST_DATABASE_URL` added.
- Integration tests: `tests/integration/{setup,helpers}.ts` and `auth`, `profiles`, `recipients`, `runs` test files.
- Bug fixed: the `q.*` query helpers in `src/lib/validation/common.ts` typed every value as `unknown`
  (`single()` took a non-generic `z.ZodType`), so no route using them could compile.

### Verification (actual results)

| Check                            | Result                                                                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seed against Postgres (Phase A)  | ✅ Run twice. First run created the admin and "Web & Zoho Development" v1 (default; 500.00 fixed; score 75; 10 alerts; payment verification required) with audit rows; second run changed nothing |
| Integration tests                | ✅ 28/28 (auth 7, health 1, profiles 9, recipients 3, runs 8)                                                                                                                                     |
| Unit tests                       | ✅ 81/81                                                                                                                                                                                          |
| Prettier, ESLint, `tsc --noEmit` | ✅ clean                                                                                                                                                                                          |
| `next build --webpack`           | ✅ 23 routes plus the proxy                                                                                                                                                                       |
| `next build` (Turbopack)         | ⚠️ Fails in the worktree only: its `node_modules` is a junction outside the project root. To run on `main` after merge                                                                            |

Integration coverage includes: generic 401, disabled user, login CSRF, 11th login attempt returns 429,
logout invalidates the session, optimistic-lock 409, server-side configuration validation, VIEWER 403,
cross-user 404 for profiles, runs, jobs and recipients (acceptance #17), CSRF on PATCH, archive and restore,
duplicate, Idempotency-Key required, a repeated key returns the same run, `RUN_ALREADY_ACTIVE`,
concurrent double submit creates one run, the run snapshot is unchanged after a profile edit (acceptance
#13 and #14), cancelling a queued run, list pagination and filter validation, and a full mock run end to
end in which every qualified lead scores at least 75, is fixed-price and has verified payment.

### Open items and risks

- `clientIp()` trusts `X-Forwarded-For`. That is correct behind the production reverse proxy, but without
  one the per-IP login limit can be bypassed; the per-e-mail limit still applies.
  Phase E: in production Caddy discards client-sent `X-Forwarded-For` (verified live 2026-10-15); the local full
  stack binds `web` to `127.0.0.1`.
- The per-e-mail limit lets someone lock a known account out of login for up to 15 minutes (accepted
  trade-off of decision 4).
- `GET /api/runs/:id` returns `leaseOwner` (an internal executor id). Low sensitivity.
- The main checkout needs its own `.env` (copy `.env.example`); the generated one exists only in the worktrees.

## Phase B2 (`2e1ea54`, merged to `main` as `41e8d95`)

### Decisions (grilling round 2, accepted by the developer 2026-10-11, "accept all")

1. Manual retry: `FAILED_RETRYABLE` any time; `FAILED_PERMANENT` allowed (re-reserved first, opt-in rechecked,
   audited); `UNCERTAIN` only after 15 minutes and an explicit confirmation; `SENT`/`DELIVERED`/`READ` never.
2. Integration checks run only on "Test connection" (rate limited); reads return the stored result, flagged stale
   after 1 hour. Database `select 1`, WhatsApp credential check, OpenAI `models.retrieve` (free), n8n `/healthz`,
   Upwork configuration only.
3. Dashboard: totals over everything the user may see (ADMIN: all), a 30-day daily series, no caching.
4. Audit log: ADMIN only.
5. WhatsApp webhook: valid `X-Hub-Signature-256` required and refused entirely without `WHATSAPP_APP_SECRET`;
   raw bodies not stored; forward-only statuses (failed after sent becomes `FAILED_PERMANENT`); unknown ids get 200.
6. WhatsApp test message: opted-in recipients only, `hello_world`, 3 per 10 minutes, audited, not stored as a notification.

### Implemented

- Services: `src/modules/notifications/{service,webhook}.ts`, `src/modules/integrations/service.ts`,
  `src/modules/dashboard/service.ts`, `src/modules/exports/{service,http}.ts`, `listAuditLogs` in
  `src/modules/audit/service.ts`, shared list schemas `src/modules/{runs,jobs}/list-query.ts`.
- Every WhatsApp send carries `biz_opaque_callback_data` = the notification's idempotency key
  (`OutboundMessage.callbackData`, `cloud-whatsapp.ts`, `delivery.ts`).
- `AiEvaluator.checkConnection()` (OpenAI and mock).
- 13 new routes (36 in total): `notifications` (+ `[id]/retry`), `runs/[id]/notifications`, `integrations/status`,
  `integrations/[provider]/check`, `integrations/[provider]/test` (only `whatsapp`), `dashboard`,
  `exports/leads.csv`, `exports/runs.csv`, `audit-logs`, `internal/runs/[id]/steps/[step]`,
  `internal/runs/[id]/fail`, `webhooks/whatsapp` (GET and POST).
- `.env.example`: webhook variables now marked as required for the webhook.

### Verification (actual results)

| Check                            | Result                                                                  |
| -------------------------------- | ----------------------------------------------------------------------- |
| Unit tests                       | ✅ 86/86 (5 new for the webhook parser)                                 |
| Integration tests                | ✅ 46/46 (18 new: notifications 9, platform 9)                          |
| Prettier, ESLint, `tsc --noEmit` | ✅ clean                                                                |
| `next build --webpack`           | ✅ 36 routes plus the proxy                                             |
| `next build` (Turbopack)         | ⏳ To run on `main` after merge (worktree `node_modules` is a junction) |

Covered: no repeat alert to the same recipient on a rerun (acceptance #7), the per-run limit (acceptance #8),
a failed send keeps the qualification and can be retried (acceptance #11), an uncertain send is not retried
early or unconfirmed (acceptance #16), cross-user 404 and VIEWER 403 on retry, webhook SENT→DELIVERED→READ with
backwards and unknown updates ignored, UNCERTAIN reconciled through `biz_opaque_callback_data` (audited),
invalid signature 401, verification handshake (wrong token and a script challenge refused), integration
statuses and checks, test message opt-in rule, dashboard totals and isolation, CSV filters, truncation header
and formula-injection escaping, audit log ADMIN-only, internal endpoints (unsigned 401, a full run driven by
signed steps, error workflow marks FAILED with the secret removed from the stored message).

Finding during testing: run summaries (`alertOnFailure`) are separate messages and are not limited by
`maxPerRun`. The mock feed ends runs as `COMPLETED_WITH_ERRORS` (scripted AI errors), so it sends one failure summary.

### Open items and risks

- Obsolete since 2026-11-14 (WhatsApp and its webhook removed): a status webhook that arrived while a row was still `SENDING` was ignored (`SENDING → DELIVERED` is not an allowed
  transition). A later `read` still advances it, but if the recipient has read receipts off, the row can stay
  `SENT` although it was delivered. Not handled yet.
- ~~UNCERTAIN reconciliation only works with the real Cloud provider~~: WhatsApp removed 2026-11-14; there is no
  delivery-status webhook any more.
- `integration_status` is shared by all users; it holds only non-secret configuration and results.

## Phase C: UI, grilled decisions (accepted by the developer 2026-10-11, "accept all")

1. Split into C1 (design system, layout, login, Dashboard, Run Agent), C2 (Search History and run detail,
   Qualified Leads, All Jobs), C3 (Profiles editor, Notifications, Integrations, Settings, Audit Logs).
2. Pages read through server components calling the services directly with the signed-in user; mutations and
   polling go through `/api/**` (CSRF, rate limits, idempotency). No new data-fetching library.
3. Visual direction: calm and data-dense, neutral surfaces, one teal accent, status colours, Inter, light default
   with a dark toggle, no gradients or decorative motion.
4. Mock data is labelled: a demo-mode banner naming each mocked integration and a "Mock source" badge on runs.
5. Profile editor (C3): tabs, one save = one version, unsaved-changes guard, shared Zod validation, live weight
   total, 409 conflict dialog.
6. Playwright Chromium downloaded; smoke tests per part, full e2e in Phase F.
7. WCAG 2.2 AA target, tables scroll inside their panel on phones, English only.

## Phase C1 (`f894985`, merged to `main` as `71a0b50`)

### Implemented

- Tokens in `src/app/globals.css`. Chart series colours were checked with the `dataviz` skill's validator:
  `#0f766e` failed the chroma floor (reads grey in a chart), so the series use `#0a9a8a`/`#2a78d6` (light) and
  `#10a594`/`#3987e5` (dark); both pairs pass every check against the real surfaces.
- Components in `src/components/ui/` (button, field, badge with `StatusBadge`, panel, dialog and sheet, time),
  `src/components/layout/` (app shell, navigation), `src/components/dashboard/` (metric strip, daily chart),
  `src/components/runs/` (funnel rail, run launcher, live run progress).
- Pages: `/login`, `/dashboard`, `/run`, `/run/[id]` (route group `src/app/(app)/` validates the session through
  `requireUser()` in `src/lib/auth/current-user.ts`).
- Browser helpers: `src/lib/http/client.ts` (`apiFetch`, `ApiError`, idempotency keys), `src/lib/ui/use-polling.ts`.
- Navigation items for C2/C3 pages are disabled with "Soon" instead of linking to 404s.
- Playwright: `playwright.config.ts`, `tests/e2e/{global-setup.ts,smoke.spec.ts}`.
- `AGENTS.md`: written by `next dev` (Next.js 16 agent rules); re-created if deleted, so committed.

### Verification (actual results)

| Check                            | Result                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| Playwright smoke tests           | ✅ 5/5 against a production build (`next build --webpack` + `next start`), 1.4 min           |
| Unit / integration tests         | ✅ 86/86, 46/46                                                                              |
| Prettier, ESLint, `tsc --noEmit` | ✅ clean                                                                                     |
| Visual review (screenshots)      | ✅ login, dashboard light/dark, run page, confirm dialog, live and finished run, phone width |
| Browser console                  | ✅ no errors in the final screenshot run                                                     |
| On `main` after merge            | ✅ `next build` (Turbopack), unit 86/86, integration 46/46, Playwright smoke 5/5             |

### Bugs found during review and fixed

- Phone width: the page was 600 px wide on a 390 px screen (grid children could not shrink below their tables) and
  panel headers squeezed titles into a narrow column. `Panel` now has `min-w-0` and a wrapping header; the smoke
  test asserts no horizontal scroll.
- Login form: a submit before React hydrated fell back to a native GET, putting email and password in the URL.
  The form now uses `method="post"`; a smoke test checks it.
- Chart load animation hid bars in early screenshots and is decorative motion; disabled.
- Copy: "1 AI errors", "Ai errors", and a noisy finalization metrics line.

### Open items

- ~~Run detail with per-job results and qualification reasons arrives with Search History (C2)~~: done in C2
  (`/history/[id]`; `/run/[id]` links there when finished).
- E2E tests run against `next dev` stalled for about 49 minutes once (on-demand compile); they now use a production build.
- Times render in the viewer's local zone; the 30-day chart uses UTC days and says so.

## Phase C2 (`880601c`, merged to `main` as `d742e0a`)

### Decisions (grilled, accepted by the developer 2026-10-12, "accept all")

1. Server-side filtering, sorting and paging with all table state in the URL; one shared `DataTable`
   (TanStack Table, manual mode).
2. Full run detail at `/history/[id]` (summary, frozen snapshot, Qualified/Rejected/Uncertain/All tabs with reasons
   and scores, alerts, stages); `/run/[id]` stays the live view and links there when the run is finished.
3. Job detail is a dedicated page `/jobs/[id]` (not a drawer), shared by Qualified Leads and All Jobs.
4. Filter bar above each table: immediate apply, 300 ms debounced search, native date inputs, "Clear filters",
   CSV export with the current filters.
5. Snapshot shown as a readable summary plus a collapsible raw JSON view.
6. "Uncertain" = Needs review, AI error, Pending AI (plus New / Source error).

### Implementation choices made during the build (not grilled)

- Date-range upper bounds: a bare `YYYY-MM-DD` "to" means the end of that UTC day (`q.endDate()` in
  `src/lib/validation/common.ts`), applied in the shared list schemas (`src/modules/{runs,jobs}/list-query.ts`) so
  pages, `/api/runs`, `/api/leads` and the CSV exports agree.
- Export links are built server-side from validated filters (`src/lib/ui/export-href.ts`), so the export endpoint
  never receives UI-only values such as `decision=any`.
- Page search params that fail validation are dropped instead of producing an error (`src/lib/validation/search-params.ts`).
- Qualified Leads defaults to decision `QUALIFIED`; "Any status" (`decision=any`) lifts the filter.
- The outcome selector on the run detail page uses toggle buttons with `aria-pressed` rather than ARIA tabs
  (tabs would also require arrow-key navigation).
- On small screens the filter bar collapses behind a "Filters (n active)" button.
- `ProfileSummary` moved to `src/components/profiles/profile-summary.tsx`, with a detailed mode used for the run snapshot.

### Implemented

- Pages: `src/app/(app)/history/page.tsx`, `history/[id]/page.tsx`, `leads/page.tsx`, `jobs/page.tsx`,
  `jobs/[id]/page.tsx`; small changes to `dashboard/page.tsx` and `run/page.tsx`.
- Components: `src/components/table/{data-table,filters}.tsx`, `src/components/history/{runs-table,run-jobs-tabs}.tsx`,
  `src/components/leads/leads-table.tsx`, `src/components/jobs/jobs-table.tsx`,
  `src/components/profiles/profile-summary.tsx`, `src/components/ui/copy-button.tsx`; `src/components/runs/run-progress.tsx`
  links to run detail; `src/components/layout/nav.ts` enables the C2 navigation items.
- Helpers: `src/lib/ui/use-url-state.ts`, `src/lib/ui/export-href.ts`, `src/lib/validation/search-params.ts`,
  `q.endDate()` in `src/lib/validation/common.ts`.
- Tests: `tests/unit/list-params.test.ts` (7 new), 2 new smoke tests in `tests/e2e/smoke.spec.ts`.

### Verification (actual results)

| Check                            | Result                                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Unit tests                       | ✅ 93/93 (7 new in `tests/unit/list-params.test.ts`)                                                              |
| Integration tests                | ✅ 46/46                                                                                                          |
| Prettier, ESLint, `tsc --noEmit` | ✅ clean                                                                                                          |
| Playwright smoke tests           | ✅ 7/7 against a production build, run twice in a row (2.8 min, then 1.2 min) at the developer's request          |
| Visual review (screenshots)      | ✅ against a production server (details below)                                                                    |
| Browser console                  | ✅ no errors                                                                                                      |
| Leads CSV export                 | ✅ 200, 5 rows, not truncated                                                                                     |
| On `main` after merge            | ✅ `next build` (Turbopack), unit 93/93, integration 46/46; Playwright 7/7 on the second attempt (see note below) |

Playwright on `main`: the first attempt crashed during the webpack build (`WasmHash._updateWithBuffer ... reading 'length'`)
because of a stale webpack cache in the main checkout's `.next/cache/webpack`. Only that cache folder (275 MB) was
deleted; the second attempt passed 7/7.

New smoke tests: history → run detail Rejected tab → job detail → leads (any status) → jobs filtered by
`FILTERED_OUT`; and no horizontal scroll at 390 px on `/history`, `/leads`, `/jobs`.

Screens reviewed: history; run detail on a mock run (Qualified 5 / Rejected 10 / Uncertain 3 / All 18); rejected
reasons (budget below minimum, payment unverified/unknown, EUR without exchange rate, hourly excluded, score 74 below
75); job detail; leads; filtered jobs; phone width.

### Bugs found during review and fixed

- ESLint `react-hooks/set-state-in-effect` in the search filter: switched to adjusting state during render.
- Job detail repeated a dimension's explanation as its evidence bullet; duplicates are now hidden.
- On phones the 12 lead filters pushed results below the fold; the filters now collapse.
- The runs/leads "to" date excluded the selected day in the API and CSV export; fixed with `q.endDate()`.

### Open items

- ~~C3 (Profiles editor, Notifications, Integrations, Settings, Audit Logs) not started~~: split into C3a (profiles,
  merged `e650286`) and C3b (committed `d18e5f8`).
- The run detail notification list shows at most 100 alerts per run (no paging there yet).
- The breadcrumb on `/jobs/[id]` always says "All Jobs", even when opened from Qualified Leads.

## Phase C3: grilled decisions (accepted by the developer 2026-10-12, "accept all")

1. Split into C3a (Search Profiles list, full editor, version history) and C3b (Notifications, Integrations,
   Settings, Audit Logs), merged separately.
2. Version history shows, per version, plain-language differences from the previous version, the author, the time
   and the change note. "Restore this version" saves the old settings as a **new** version (audited); history is
   never rewritten.
3. Keyword and country lists use chip inputs (Enter to add, × to remove); skills are rows of a name plus alias chips;
   everything is keyboard usable.
4. Only recipients with confirmed opt-in can be selected in a profile; opt-in is confirmed in Settings with an
   explicit, audited statement (C3b).
5. New `POST /api/auth/password` in C3b: current password required, new password at least 12 characters, rate
   limited, signs out other sessions, audited.
6. Notifications page (C3b): Retry for failed sends; "delivery unknown" shows a disabled button with a countdown to
   15 minutes, then a dialog with a required "recipient did not receive it" checkbox; never for sent/delivered/read.
7. Audit Logs (C3b): ADMIN only, filters (action, entity type, user, dates), each entry expands to a before/after
   diff; hidden from other roles, which get not-found.
8. Integrations page (C3b): one panel per integration with status, last checked / last successful, message, "Test
   connection" (OPERATOR and above), setup instructions naming environment variables only; WhatsApp test message with
   a recipient choice and confirmation; Upwork explains why live search is blocked.

## Phase C3a (`e650286`, merged to `main` by fast-forward, docs `a82ddab`)

### Implemented

- `/profiles` list (`src/app/(app)/profiles/page.tsx`, `src/components/profiles/profile-actions.tsx`): default and
  archived badges, a one-line rule summary, "Show archived" toggle, Duplicate / Set as default / Archive (with
  confirmation) / Restore.
- `/profiles/new` and `/profiles/[id]` (`src/app/(app)/profiles/{new,[id]}/page.tsx`,
  `src/components/profiles/profile-editor.tsx`): tabbed editor (General, Skills & keywords, Budget & job type,
  Client, AI scoring, Notifications) validated with the server's `profileConfigSchema` via `zodResolver`.
  - Tabs containing errors get a red marker; server 400 field errors are mapped onto the fields.
  - Live weight total; one save = one version, with an optional change note.
  - 409 `VERSION_CONFLICT` dialog: keep editing, or discard and load the latest version; never overwrites.
  - Unsaved-changes guard on tab close and on in-app link clicks (`window.confirm`).
  - Read-only for VIEWERs and for archived profiles.
  - Only opted-in, non-archived recipients are selectable (`src/components/profiles/recipient-options.ts`).
- Version history (`src/components/profiles/version-history.tsx`): diffs from `src/modules/profiles/diff.ts`
  (`diffConfigs`; money shown with currency, recipients by masked label), author e-mail via
  `listVersionsWithAuthors` in `src/modules/profiles/service.ts`; "Restore" saves as a new version.
- New accessible primitives: `src/components/ui/{tabs,chip-input,checkbox}.tsx` (WAI-ARIA tabs with arrow keys,
  Home and End); list editors in `src/components/profiles/list-editors.tsx`.
- Navigation: Profiles enabled in `src/components/layout/nav.ts`.
- Tests: `tests/unit/profile-diff.test.ts` (4 new), `tests/e2e/profiles.spec.ts` (5 new), `tests/e2e/auth.setup.ts`
  and `tests/e2e/helpers.ts`; `tests/e2e/smoke.spec.ts` and `playwright.config.ts` changed to reuse one session;
  `.gitignore` ignores `tests/e2e/.auth/`.

### Implementation choices made during the build (not grilled)

- New profiles start from `defaultProfileConfig(null)` (the initial business defaults, editable).
- A "Run this profile" link on the profile page, in the style of the run page.
- The unsaved-changes guard intercepts in-app anchor clicks because the App Router has no route-change events.

### Verification (actual results)

| Check                            | Result                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| Unit tests                       | ✅ 97/97 (4 new in `tests/unit/profile-diff.test.ts`)                                 |
| Integration tests                | ✅ 46/46                                                                              |
| Prettier, ESLint, `tsc --noEmit` | ✅ clean                                                                              |
| Playwright                       | ✅ 13/13 (1 setup + 12 tests), 4.4 min on the final run                               |
| Visual review (screenshots)      | ✅ list; General, Skills, Budget, AI, Notifications tabs; invalid weights; phone list |
| Browser console                  | ✅ no errors                                                                          |
| `next build` (Turbopack)         | ⏳ Not recorded as run on `main` after the C3a merge; see C3b                         |

New profile e2e tests: create, edit budget, history shows $500 → $750, restore as version 3; invalid weights
(115/100) blocked with a tab marker and the API still at version 1; a stale save from a second tab gets the conflict
dialog and the other tab's version 2 is kept; the unsaved-changes prompt keeps the user on the page;
duplicate / archive / restore.

### Bugs found during review and fixed

- React Hook Form submits disabled registered fields as `undefined`. The recipient select, the WhatsApp checkbox and
  a form-wide disabled fieldset during submit would have made saves fail validation; fields are no longer disabled
  except in read-only mode.
- "Load the latest version" after a conflict would have triggered the browser's leave-page prompt; a guard flag now
  skips it.
- Exchange-rate rows are a map keyed by currency, so a second blank row would overwrite the first; adding is
  disabled while a blank row exists.
- Version diffs showed "500.00 → 750.00"; money now shows with its currency.
- The browser suite signed in 12 times per run and tripped the real login rate limit (10 per e-mail per 15
  minutes) on the 11th. Tests now sign in once in a Playwright setup project and reuse the session
  (`tests/e2e/auth.setup.ts`, saved state gitignored at `tests/e2e/.auth/`); only the sign-in/sign-out tests log in
  fresh.

### Open items

- ~~C3b (Notifications, Integrations, Settings, Audit Logs) not started~~: committed `d18e5f8` (see below).
- The unsaved-changes guard does not catch browser back/forward within the app (only tab close and link clicks).
- ~~The Settings page referenced by the Notifications tab hint arrives in C3b~~: `/settings` added in C3b.

## Phase C3b (`d18e5f8` + docs `3730daf`, merged to `main` by fast-forward on 2026-10-15)

Decisions: Phase C3 decisions 4 to 8 above, confirmed in the C3b grilling (accepted by the developer, "accept all").

### Implemented

- `/notifications` (`src/app/(app)/notifications/page.tsx`, `src/components/notifications/{notifications-table,retry-button}.tsx`):
  status filter groups, message preview, Retry. `FAILED_*` can be retried any time; `UNCERTAIN` only after 15 minutes
  and a required "recipient did not receive it" confirmation (`src/modules/notifications/retry-policy.ts`).
- `/integrations` (`src/app/(app)/integrations/page.tsx`, `src/components/integrations/integration-actions.tsx`):
  stored status per provider, per-provider "Test connection", WhatsApp test message to an opted-in recipient, setup
  instructions listing environment variable names only, Upwork live search shown as blocked.
- `/settings` (`src/app/(app)/settings/page.tsx`, `src/components/settings/{change-password-form,recipients-manager,theme-choice}.tsx`):
  - Change password: new `POST /api/auth/password` (`src/app/api/auth/password/route.ts`, `src/modules/auth/service.ts`),
    VIEWER and above, current password required, new password at least 12 characters and different from the current one,
    rate limited to 5 per 15 minutes per user (`passwordChange` in `src/lib/security/rate-limit.ts`), ends the user's
    other sessions, audited as `auth.password_change`.
  - WhatsApp recipients manager: opt-in confirm / withdraw, archive.
  - Theme choice.
- `/audit` (`src/app/(app)/audit/page.tsx`, `src/components/audit/audit-table.tsx`): ADMIN only (other roles get
  not-found), filters by action, entity type, user and dates, before/after diff via `src/lib/ui/json-diff.ts`.
- Navigation: every item enabled; the "Soon" branch removed (`src/components/layout/{nav.ts,app-shell.tsx}`).
- Tests: `tests/unit/json-diff.test.ts` (4 new), `tests/integration/password.test.ts` (5 new), a regression test in
  `tests/integration/platform.test.ts`, `tests/e2e/operations.spec.ts` (5 new); `tests/e2e/smoke.spec.ts` phone
  no-scroll test now covers 8 list pages.

### Bugs found during review and fixed

- The run pipeline's `job_source` `integration_status` upsert wrote no message and never refreshed `last_success_at`.
  Fixed in `src/modules/runs/engine/discovery.ts`, with an integration regression test.
- `/notifications` scrolled horizontally on phones (`scrollWidth` 955 at 390 px): absolutely positioned cell content
  escaped the unpositioned `overflow-x-auto` wrapper. Fixed with `relative overflow-x-auto` in
  `src/components/table/data-table.tsx`, `src/app/(app)/dashboard/page.tsx` and `src/app/(app)/history/[id]/page.tsx`.
- Stale webpack cache crash (`WasmHash`, as seen on `main` in C2): browser tests now build into `.next-e2e`
  (`NEXT_DIST_DIR`, read as `distDir` in `next.config.ts`, set in `playwright.config.ts`); the folder is ignored by git,
  Prettier and ESLint and excluded in `tsconfig.json`.

### Verification (actual results, in the worktree)

| Check                            | Result                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| Prettier, ESLint, `tsc --noEmit` | ✅ clean                                                                                |
| Unit tests                       | ✅ 101/101 (4 new in `tests/unit/json-diff.test.ts`)                                    |
| Integration tests                | ✅ 52/52 (incl. 5 new in `tests/integration/password.test.ts`)                          |
| Playwright                       | ✅ 18/18 (5 new in `tests/e2e/operations.spec.ts`; phone no-scroll covers 8 list pages) |
| `next build --webpack`           | ✅ (the build used by the e2e run)                                                      |
| `next build` (Turbopack)         | ⏳ To run on `main` after merge                                                         |

### Open items

- ~~Merge to `main`: requested by the developer on 2026-10-13 but not done (isolation guard blocked git on the main
  checkout); Phase D was stacked on this branch instead~~: `main` fast-forwarded `a82ddab` → `727c19b` on 2026-10-15
  (C3b, D, E, F together), at the developer's request. Turbopack build verified in Phase G.
- Next phases: ~~D (n8n workflows)~~ committed `9cf72ad`, E (Docker), F (tests), G (docs).

## Phase D: n8n run workflow (`9cf72ad` on `phase-d-n8n`, stacked on `worktree-phase-c3b-ops`; merged to `main` 2026-10-15)

### Decisions (grilled, accepted by the developer 2026-10-13, "accept all")

1. Merge C3b into `main` first. Blocked (see C3b open items), so D was built on a branch stacked on C3b.
2. One orchestration-only workflow that loops over the app's signed internal step endpoint; all business logic stays
   in the app.
3. Inbound webhook protected by an n8n Header Auth credential only; no HMAC check inside n8n. Reason: a replayed
   trigger is harmless because steps are idempotent and the run lease prevents parallel execution.
4. Outbound calls signed in n8n with the Crypto node (HMAC-SHA256) over the raw body, matching the app's verification.
5. Secrets reach n8n through environment variables (`$env`, which needs `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`). Trade-off
   documented in `n8n/documentation/README.md`: every workflow on that n8n instance can read those variables.
6. Each step call retries on failure (3 tries, 5 s apart); an in-workflow error branch reports to `/fail`; a 500-step
   guard stops runaway loops. No separate Error Trigger workflow, because it does not receive the run id.
7. Verify end to end in a temporary `n8nio/n8n:2.42.7` container, plus a static JSON test of the workflow, plus docs.

### Implemented

- `n8n/workflows/leadpilot-run.json` ("LeadPilot – run pipeline"): webhook "Run requested" (Header Auth credential
  "LeadPilot webhook secret") → "Valid run id?" (UUID check before any URL is built; otherwise "Ignore invalid
  request") → loop "Build step request" → "Sign step request" (Crypto) → "Run step" → "Read step result" →
  "Run finished?" / "Too many steps?" / "Wait requested?" ("Wait before next step" honours `retryAfterMs`) → "Done".
  Error branch: "Run owned elsewhere?" (`LEASE_HELD`) → "Leave run to its owner"; otherwise "Describe failure" →
  "Sign failure report" → "Report failure" (`/api/internal/runs/:id/fail`).
- `n8n/documentation/README.md`: run flow, security, failure handling, setup (n8n env vars, app vars, credential,
  import and publish), verified behaviour.
- `.env.example`: comment naming the n8n-side variables (`LEADPILOT_APP_URL`, `LEADPILOT_INTERNAL_API_SECRET`,
  `N8N_BLOCK_ENV_ACCESS_IN_NODE`) and the webhook credential; names only.
- `assertNoOtherLeaseHolder()` in `src/modules/runs/engine/context.ts` (exported from `engine/index.ts`), called by
  `src/app/api/internal/runs/[id]/fail/route.ts` (see bug below).
- Tests: `tests/unit/n8n-workflow.test.ts` (9 new: graph connectivity, webhook path and credential, UUID check, signing,
  only step/fail endpoints, step-to-stage map, retry and error branches, loop and wait, no secrets in the JSON);
  `tests/integration/platform.test.ts` (2 new: a duplicate execution cannot fail a run another execution is driving;
  any execution may fail once the previous lease expired).

### Bug found and fixed during D

- A duplicate n8n execution for the same run gets `LEASE_HELD` from the step endpoint, took the error branch and called
  `/fail`, and `failRun` had no ownership check, so it marked a healthy run `FAILED`. Fix: `/fail` now returns 409
  `LEASE_HELD` while a different executor (`n8n:<executionId>`) holds a live lease; without an `executionId` any live
  lease blocks. The workflow also routes `LEASE_HELD` to "Leave run to its owner" instead of reporting failure.

### Verification (actual results)

| Check                            | Result                                                   |
| -------------------------------- | -------------------------------------------------------- |
| Prettier, ESLint, `tsc --noEmit` | ✅ clean                                                 |
| Unit tests                       | ✅ 110/110 (9 new in `tests/unit/n8n-workflow.test.ts`)  |
| Integration tests                | ✅ 54/54 (2 new in `tests/integration/platform.test.ts`) |
| Playwright                       | ✅ 18/18                                                 |
| Live n8n (see below)             | ✅ with the caveat below                                 |
| `next build` (Turbopack)         | ⏳ To run on `main` after merge                          |

Live checks on 2026-10-13 against a temporary `n8nio/n8n:2.42.7` container, the app as a production build on the test
database, mock providers:

- Run started from the app → `COMPLETED_WITH_ERRORS` in about 2–3 s through 8 step calls (with-errors is expected from
  the mock fixtures' scripted AI errors).
- Wrong webhook secret → 403. Non-UUID run id → ignored.
- Unknown run id → error branch → signed `/fail` passed the signature check (404 run not found).
- Duplicate trigger after completion → stops on the terminal status.
- Duplicate trigger while the lease is held → "Leave run to its owner"; the run stays `RUNNING`.

Caveat: the app build used for the live checks predates the `/fail` lease guard; the guard itself is covered by the
integration tests only.

### Open items

- Not verified: n8n crashing mid-run followed by Resume; live providers; behaviour with a wrong internal API secret.
- Known quirk: the webhook answers 200 instead of 202 in n8n 2.42.7; the app accepts any 2xx.
- ~~Merge C3b and D into `main`; then the Turbopack build~~: merged 2026-10-15 (`727c19b`); Turbopack build verified in Phase G.
- ~~Next: Phase E (Dockerfile, compose, Caddy, backups; will add the n8n container, its env vars and the credential
  import)~~: committed `7e34456` (see below). Then F and G.

## Phase E: Infrastructure (`62d69cc` WIP 2026-10-13 + `7e34456` 2026-10-15 on `phase-e-docker`, stacked on D; merged to `main` 2026-10-15)

Full write-up, including the live verification table, in `docs/deployment.md`.

### Decisions and reasons

1. The production override (`docker-compose.prod.yml`) removes every published port except Caddy's, using Compose's
   `!reset` tag (needs Compose v2.24+; verified with v5.4.0). Postgres, web and n8n are reachable on the Docker
   network only.
2. The n8n editor is not published in production; the operator reaches it through an SSH tunnel to the container
   address. Reason: with `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` (Phase D decision 5) anyone who can edit workflows can
   read n8n's environment, including `N8N_ENCRYPTION_KEY` and `LEADPILOT_INTERNAL_API_SECRET`.
3. HSTS `max-age=31536000` **without** `includeSubDomains`, because `APP_DOMAIN` may be an apex domain whose other
   subdomains are not served by LeadPilot.
4. Restore loads the dump into a scratch database first (a bad file changes nothing), then stops `web` and swaps the
   databases by rename in one transaction, keeping `<db>_pre_restore_<timestamp>` for rollback.
5. `n8n-data` and `caddy-data` are not backed up: the workflow and credential are re-imported by `n8n-import` on every
   start, and Caddy re-issues certificates. `.env` must be backed up separately by the operator (without
   `AUTH_SECRET` and `N8N_ENCRYPTION_KEY` a restored server cannot work as before).
6. Off-site copying of dumps is **not implemented**; documented as an operator responsibility.

### Implemented

- `Dockerfile`: stages `deps` → `build` (`npm run build`, no secrets needed at build time) → `runner` (default target;
  Next `output: "standalone"` bundle + static assets, non-root `node` user, `HEALTHCHECK` on `/api/health`) and
  `migrator` (dependencies + sources, `npm run db:migrate`, also used for the seed). Base image `node:22.23.3-alpine3.24`.
- `.dockerignore`: excludes `.git`, `.claude`, `node_modules`, build output, test artefacts, `backups`, `.env*` (except
  `.env.example`) and the local progress log/state.
- `docker-compose.yml` (project `leadpilot`): `postgres` (16.6-alpine, `127.0.0.1:${POSTGRES_PORT:-55432}`) always; with
  `--profile stack`: one-shot `migrate`, `web` (`127.0.0.1:${WEB_PORT:-3000}`, starts after `migrate` exits 0), one-shot
  `n8n-import` (builds the Header Auth credential from `N8N_WEBHOOK_SECRET` in a mode-600 temp file, imports and
  publishes `n8n/workflows/leadpilot-run.json`), and `n8n` (`n8nio/n8n:2.42.7`, `127.0.0.1:${N8N_PORT:-5678}`,
  health check on `/healthz`). Shared app variables in the `x-app-env` anchor with defaults mirroring `env.ts`.
- `docker-compose.prod.yml`: `!reset` ports on postgres/web/n8n, `APP_BASE_URL=https://${APP_DOMAIN}` for web, and
  `caddy` (`caddy:2.11.7-alpine`, ports 80/443/443-udp, volumes `caddy-data`, `caddy-config`).
- `deploy/Caddyfile`: automatic Let's Encrypt (`ACME_EMAIL`), zstd/gzip, HSTS, `Server` header removed,
  `/api/internal/*` answered 404 (second layer on top of HMAC), `reverse_proxy web:3000` with no `trusted_proxies` so a
  client-sent `X-Forwarded-For` is discarded (addresses the B1 open item about `clientIp()` trusting that header).
- `scripts/backup-db.sh`: `pg_dump --format=custom` inside the postgres container, written to a `.partial` file,
  rejected if empty, checked with `pg_restore --list`, then renamed; `umask 077`; deletes dumps older than
  `BACKUP_KEEP_DAYS` (default 14, validated as a whole number); `BACKUP_DIR` default `backups`. Cron line documented.
- `scripts/restore-db.sh`: requires `--yes`; scratch database `<db>_restore` loaded with
  `pg_restore --single-transaction --exit-on-error`; stops `web` if running (restarted by an EXIT trap); swaps by
  rename in one `psql --single-transaction`.
- `.env.example`: `WEB_PORT`, `N8N_PORT`, `N8N_ENCRYPTION_KEY`, `APP_DOMAIN`, `ACME_EMAIL` (names and comments only).
- `docs/deployment.md` (new): services, ports, production setup, updating, n8n editor access, backups and restore,
  security notes, verification, troubleshooting. `n8n/documentation/README.md` points to it for the Docker setup.
- `package-lock.json` changed in `62d69cc` (entries added/removed, for example nested `ajv`, `picomatch`, `@emnapi/*`).
  Reason for the lockfile change: needs developer confirmation (commit message does not say).

### Verification (actual results)

| Check                                        | Result                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------- |
| Prettier `format:check`, ESLint, `tsc`       | ✅ clean / exit 0 / exit 0 (after the last change)                                 |
| Unit tests                                   | ✅ 110/110                                                                         |
| Integration tests                            | ✅ 54/54                                                                           |
| `sh -n` on both scripts                      | ✅ OK                                                                              |
| ShellCheck                                   | ⏳ Not run (not installed)                                                         |
| `next build`                                 | ✅ inside the Docker image build (`runner` target)                                 |
| Live Docker stack (2026-10-15, listed below) | ✅ all checks in the `docs/deployment.md` "Verification (2026-10-15)" table passed |

Live checks on Windows 11, Docker Desktop (Engine 29.7.2, Compose v5.4.0), isolated Compose project, throwaway secrets,
mock providers, `RUN_EXECUTOR=n8n`; Caddy on `127.0.0.1:8080/8443` with `APP_DOMAIN=localhost` (Caddy local CA,
because port 80 was taken):

- Images build; `migrate` and `n8n-import` exit 0; `web`, `n8n`, `postgres` healthy. Seed via the `migrate` image works.
- Run started over the API and executed by n8n: `COMPLETED_WITH_ERRORS` in 2–3 s, all 7 stages completed (expected with
  mock fixtures).
- Production override: only Caddy publishes ports (web and n8n host ports refuse connections).
- HTTP → HTTPS 308; HSTS present, `Server` removed; `POST /api/internal/...` through Caddy → 404; login and run over
  HTTPS with a `Secure` session cookie; spoofed `X-Forwarded-For` / `X-Real-IP` ignored (real peer address recorded).
- Backup → change data → restore: data back to the backup state, app healthy, a run completed afterwards. Corrupt dump
  rejected with live data unchanged; restore without `--yes` refused.

Not run in this phase: Playwright.

### Incident during the phase

Drive C: filled up during image builds; Docker Desktop's data disk went read-only and the engine hung (this is why
`62d69cc` was committed as unverified WIP). Recovered by freeing space, killing the Docker processes and running
`wsl --shutdown`; data intact. A copy of Docker's data disk was saved at `E:\docker-disk-backup\docker_data-2026-10-13.vhdx`
(8.43 GB) and **has not been deleted**; it can be removed once the developer no longer needs it. Recorded as a
troubleshooting note in `docs/deployment.md`.

### Open items

- Not verified: a real Let's Encrypt certificate on a public domain, a Linux host, behaviour after a host reboot, the
  cron schedule, n8n crashing in the middle of a run.
- Off-site copy of backups not implemented.
- On Docker Desktop all requests reach Caddy from the gateway address, so login rate limiting shares one per-IP bucket
  there; on Linux clients keep their real addresses (documented, not verified on Linux).
- A restore brings back the sessions that existed at backup time; restoring a dump from a newer app version is not
  supported (documented in `docs/deployment.md`).
- Delete `E:\docker-disk-backup\docker_data-2026-10-13.vhdx` when no longer needed (developer decision).
- ~~Merge C3b, D and E into `main`; then the Turbopack build~~: merged 2026-10-15 (`727c19b`); Turbopack build
  verified in Phase G.
- ~~Next: Phase F (tests)~~: committed `b806b52` (see below). Then Phase G (docs and final review).

## Phase F: Tests (`b806b52` 2026-10-15 on `phase-f-tests`, stacked on E; merged to `main` 2026-10-15)

Full write-up, including the acceptance-scenario mapping, in `docs/testing.md`.

### Decisions and reasons

1. **Acceptance-scenario list inferred.** The original specification's list of 17 acceptance scenarios is not in the
   repository; the developer said "use your inferred list". Seven scenarios keep the numbers already used in earlier
   test names (#7, #8, #11, #13, #14, #16, #17). The other ten were inferred from the plan and are listed by
   behaviour with "?" as the number. **Their numbering and exact wording need developer confirmation.**
2. **`OpenAiEvaluator` takes an optional injected `fetch`** (`src/modules/ai/openai-evaluator.ts`, new `getClient()`),
   the same pattern as `CloudWhatsAppProvider`, so the adapter can be tested without the network. When it is
   undefined the SDK falls back to its default fetch (checked in `node_modules/openai/client.js`:
   `options.fetch ?? Shims.getDefaultFetch()`), so production behaviour is unchanged.
3. **Concurrent-runs test asserts bounds, not an exact total**: each job is alerted at most once, each run stays
   within its limit, and the total is between 10 and 15. Reason: which run wins each job depends on timing.
4. **Live tests are a separate Vitest project (`live`)**, gated by `LIVE_TESTS=1` **and** per-service credentials
   (`describe.skipIf`). They never send a WhatsApp message (token check only); the OpenAI test makes one small paid
   request.

### Implemented

- Unit (20 new): `tests/unit/whatsapp-message.test.ts` (8, template parameters and previews),
  `tests/unit/cloud-whatsapp.test.ts` (8, request shape, accepted / rejected / uncertain classification, no secrets in
  errors), `tests/unit/openai-evaluator.test.ts` (4, `store: false`, strict JSON schema, rate limit / server error /
  timeout classification, connection states).
- Integration (7 new): `tests/integration/pipeline.test.ts` (`BLOCKED_SOURCE` without discovery; deduplication within
  and across runs, unnormalizable records skipped), `tests/integration/notifications.test.ts` (reservation 15 eligible
  / limit 10 → 10 sent; 3 eligible → 3 sent; two concurrent runs for one recipient never alert a job twice),
  `tests/integration/database-guards.test.ts` (new file: saved profile versions cannot be updated or deleted; a run's
  configuration snapshot cannot change but its status can).
- E2E (1 new): `tests/e2e/operations.spec.ts`, "the alert limit holds, and a rerun of the same profile sends no
  repeat alerts".
- Live: `tests/live/providers.test.ts` (3 tests: OpenAI key/model and one schema-valid evaluation; WhatsApp token for
  the phone number id), `vitest.config.ts` project `live`, `package.json` script `test:live`.
- `docs/testing.md` (new): suites, commands, setup, what each suite covers, live-test opt-in, the acceptance-scenario
  mapping table, and what is not covered.

### Verification (actual results, after the last change)

| Check                                  | Result                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------- |
| Prettier `format:check`, ESLint, `tsc` | ✅ clean / exit 0 / exit 0                                                         |
| Unit tests                             | ✅ 130/130 (20 new)                                                                |
| Integration tests                      | ✅ 61/61 (7 new)                                                                   |
| Playwright e2e                         | ✅ 19/19 (1 new), against `next build --webpack` + `next start`                    |
| Live project                           | ⏭️ 3 skipped: no credentials (also skipped with `LIVE_TESTS=1`, no keys in `.env`) |
| `next build` (Turbopack), `npm audit`  | ⏳ Not run in this phase; both run in Phase G (see below)                          |

### Open items

- Confirm the numbering and wording of the ten inferred acceptance scenarios (developer).
- Not covered: live OpenAI, WhatsApp (removed 2026-11-14) and Upwork; n8n crashing mid-run followed by resume; production infrastructure.
- Live tests have never run against real services (no credentials).
- ~~Merge pending, to be done by the developer~~: on 2026-10-15, at the developer's request, the Phase G session
  fast-forwarded `main` from `a82ddab` to `727c19b` (C3b, D, E, F). The developer's 4 uncommitted `.claude/skills`
  edits in the main checkout were left untouched.
- ~~Next: Phase G~~: committed `9b7b102` (see below).

## Phase G: Docs and final review (`9b7b102` 2026-10-15 on `worktree-phase-g-docs`, based on `main` `727c19b`)

Merge to `main` (fast-forward) pending at time of writing.

### Decisions (grilled; the developer pre-accepted every recommendation, "accept all the grill question ok")

1. Write `README.md` plus `docs/architecture.md`, `database.md`, `api.md`, `security.md`, `whatsapp.md`,
   `upwork-access.md` and `troubleshooting.md`. This also fixes existing links to `whatsapp.md` and `upwork-access.md`
   that pointed to files that did not exist.
2. Keep `n8n/documentation/README.md` as the single n8n document; no `docs/n8n-workflows.md`.
3. API reference as hand-written endpoint tables; no OpenAPI specification.
4. Upwork document built from Upwork's official sources with citations; anything not confirmed is flagged.
5. Final review: full automated checks plus a manual security pass against CLAUDE.md §4; fix only real defects.
6. `npm audit`: non-breaking fixes only, no `--force`.
7. Fast-forward `main` when done.

### Implemented

- `README.md` (new): what works today, development quick start, commands, stack, documentation index.
- New documents, written from the code: `docs/architecture.md` (code layout, run lifecycle, qualification,
  notification delivery guarantees, key design decisions, scalability and failure modes), `docs/database.md` (tables,
  migrations, integrity and concurrency, retention and cleanup), `docs/api.md` (conventions, endpoint tables, rate
  limits, not implemented), `docs/security.md` (trust boundaries, controls, known risks), `docs/whatsapp.md` (why
  templates, setup, delivery lifecycle, not implemented), `docs/upwork-access.md` (what the code does, what would
  unblock live discovery, what Upwork's documentation says, policy notes), `docs/troubleshooting.md`.
- `docs/testing.md`: integration count 61 → 62.
- Claims corrected in the new docs during review against the source: archive vs restore routes, the session cookie
  name, retryable WhatsApp sends are retried automatically (3 attempts, 2 s doubling, max 30 s), and a dispatch failure
  marks a new run `FAILED` with `EXECUTOR_UNAVAILABLE`.
- Upwork: Upwork's official pages returned HTTP 403 to automated fetching, so the facts in `docs/upwork-access.md` come
  from search excerpts of those official pages and are flagged as such. Live Upwork discovery remains BLOCKED.

### Defect found and fixed

- `deleteExpiredSessions` (`src/lib/auth/session.ts`) was never called, so expired session rows accumulated (they were
  already rejected on lookup). `login()` in `src/modules/auth/service.ts` now calls it after each successful login;
  new integration test "purges expired sessions on the next successful login" in `tests/integration/auth.test.ts`.

### Verification (actual results, after the last change)

| Check                               | Result                                                                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Prettier, ESLint, `tsc`             | ✅ clean                                                                                                                                |
| Unit tests                          | ✅ 130/130                                                                                                                              |
| Integration tests                   | ✅ 62/62 (1 new in `tests/integration/auth.test.ts`)                                                                                    |
| Playwright e2e                      | ✅ 19/19                                                                                                                                |
| `next build` (Turbopack)            | ✅ in the worktree with real `npm ci` `node_modules` (closes the long-standing "Turbopack build on `main`" item for C3b to F)           |
| `npm audit`                         | ✅ 0 in production dependencies; ⚠️ 9 dev-only (5 high, 4 moderate, `eslint-config-next` and `drizzle-kit` chains), fix needs `--force` |
| Manual security pass (CLAUDE.md §4) | ✅ done; one defect fixed (above); remaining risks recorded in `docs/security.md`. Not a penetration test or third-party audit          |

### Known risks (recorded in `docs/security.md`)

No Content-Security-Policy header; n8n environment access (`N8N_BLOCK_ENV_ACCESS_IN_NODE=false`); `clientIp()` trusts
`X-Forwarded-For` when Caddy is not in front; the 9 dev-only advisories; no account lockout or MFA; no user-management
UI or API; no data-retention policy; live OpenAI, WhatsApp and Upwork integrations never exercised.

### Open items

- ~~Fast-forward `main` to `9b7b102` plus this PROGRESS commit~~: `main` is at `f492a9b` (Phase H's base).
- Developer to confirm the numbering and wording of the ten inferred acceptance scenarios (Phase F).
- Live OpenAI: blocked on credentials. ~~Live WhatsApp~~: WhatsApp removed on 2026-11-14 (see below). Live Upwork discovery: BLOCKED until an approved API key with
  job-search scope, a confirmed data contract and a live adapter exist (`docs/upwork-access.md`). Phase H adds an
  interim bridge (Claude + Upwork MCP); the direct API adapter is still blocked.
- Production on a real Linux host with a Let's Encrypt certificate: not verified.

## Phase H: Upwork sync via Claude + Upwork MCP, import API, e-mail alerts (2026-11-04, `worktree-phase-h-upwork-import`)

Commits on the branch, based on `main` `f492a9b`: `f3b60d0`, `d4bd81a`, `85067a2`, `f2ebe99` (WIP) and `05b064a`
(final). **Not merged to `main`.** Full write-up, including the live verification, in `docs/upwork-sync.md`.

### Context

- Upwork's official API needs an approved key, which the new account cannot get (financial condition).
- Upwork's MCP server only accepts approved OAuth clients (its `mcp.upwork.com/.well-known` metadata gives the sign-up
  page as `registration_endpoint`), so LeadPilot cannot connect directly. Claude's own Upwork connector is used as the
  bridge: Claude fetches, LeadPilot decides what is relevant.

### Decisions (grilled 2026-11-04 in plan mode, all confirmed by the developer)

1. E-mail alerts via SMTP (nodemailer).
2. Windows Task Scheduler runs headless `claude -p "/upwork-sync"`.
3. A per-user import token.
4. An import starts a run immediately.
5. Search keywords are set in the profile UI.
6. One search per keyword plus Upwork's most-recent feed.
7. Two phases: screen first, then fetch details only for jobs that pass.
8. A keyword-coverage % rule.
9. One shared keyword list.
10. Jobs arriving during an active run are queued and a follow-up run starts.
11. E-mail recipients are managed in Settings, with opt-in.
12. Only profiles with "Upwork sync" turned on are synced.
13. Sync schedule per profile in the UI.
14. Re-imports update stored data but alert only once.
15. Unknown client data defaults to `NEEDS_REVIEW`.

Technical choices: imported jobs use source id `upwork` (the deduplication key matches a future API adapter); extra
client fields go in `jobs.source_metadata`; the run source id `upwork-import` is recorded in the run snapshot.

### Implemented

- Database: migration `database/migrations/0002_upwork_import.sql` adds `import_tokens` (unique `token_hash`),
  `import_batches`, `staged_jobs` (partial unique index: one `PENDING` row per profile, source and job id),
  `sync_state`, and `notification_recipients.email`. `phone_e164` becomes nullable and the phone check is replaced by
  a per-channel address check (`recipients_address_chk`), plus a unique index on owner, channel and lower-case e-mail.
  Schema in `src/lib/database/schema.ts`.
- Import tokens: `src/lib/auth/import-token.ts`, `src/modules/imports/tokens.ts`, routes `src/app/api/import-tokens/`
  (create; `[id]/revoke`). Shown once, stored as an HMAC, revocable, rate limited (60 calls/min,
  `src/lib/security/rate-limit.ts`); route wrapper in `src/lib/http/api.ts`.
- Import API (`src/app/api/import/`): `context` (due profiles, keywords, filters), `jobs/screen` (returns
  `detailsWanted`, stores nothing), `jobs` (stages jobs, answers with run `STARTED`/`QUEUED`), `sync-status`. Logic in
  `src/modules/imports/service.ts`; schedule in `schedule.ts`; follow-up runs in `follow-up.ts`.
- Upwork MCP payload mapping: `src/modules/job-sources/upwork-import/normalize.ts`. It strips the
  `<untrusted_participant_content>` wrapper and tracking parameters, keeps only `https://www.upwork.com` links, sets
  payment verification to true only on `VERIFIED`, treats a 0 rating with no reviews as unknown, and defaults budgets
  without a currency to USD.
- Import job source: `src/modules/job-sources/import-provider.ts` (staged jobs → run discovery). Changes in
  `src/modules/runs/{service,executor}.ts` and `engine/{context,finalization}.ts` handle the per-run source and the
  follow-up run.
- Profiles: "Search & sync" settings in `src/modules/profiles/config-schema.ts` (keywords, keyword-coverage %, sync
  on/off, interval, active hours, time zone); coverage hard filter in `src/modules/qualification/hard-filters.ts` and
  `src/modules/runs/engine/filtering.ts`; tab in `src/components/profiles/profile-editor.tsx`; diffs in
  `src/modules/profiles/diff.ts`.
- E-mail channel: `src/modules/notifications/{channels,email-provider,mock-email,smtp-email,message,recipients,service}.ts`,
  `src/modules/providers.ts`, environment variables in `src/lib/configuration/env.ts` (`EMAIL_PROVIDER` defaults to
  mock, plus SMTP settings). Selection and delivery work per channel and keep one alert per job, channel and recipient
  (`src/modules/runs/engine/{selection,delivery}.ts`).
- UI: e-mail recipients and import tokens in Settings (`src/components/settings/{recipients-manager,import-tokens-manager}.tsx`,
  `src/app/(app)/settings/page.tsx`); Upwork details on `src/app/(app)/jobs/[id]/page.tsx`; e-mail on the Integrations
  page (`src/app/(app)/integrations/page.tsx`, `src/components/integrations/integration-actions.tsx`,
  `src/app/api/integrations/[provider]/test/route.ts`).
- Agent side: skill `.claude/skills/upwork-sync/SKILL.md`, bridge `scripts/leadpilot-import.mjs`
  (`context`/`screen`/`commit`/`status`), wrapper `scripts/upwork-sync.ps1` for Task Scheduler. `--allowedTools`
  limits the agent to Upwork `list_accounts`/`find_jobs`, that script, and edits under `.upwork-sync/`. Scheduled syncs
  get no due profiles until `UPWORK_SYNC_SCHEDULED_ALLOWED=true`. `.upwork-sync/` and `logs/` are gitignored.
- Dependencies: `nodemailer` (`^10.3.1`) and `@types/nodemailer` (`^8.0.2`) were added with caret ranges, while the
  other dependencies are pinned exactly. `next` 16.4.0 → 16.4.5, `zod` 4.6.5 → 4.6.7.
- Docs: `docs/upwork-sync.md` (new); `docs/{api,database,security,architecture,testing,upwork-access}.md`, `README.md`
  and `.env.example` updated (variable names only).
- Tests: `tests/unit/email.test.ts` (new, 9), `tests/unit/upwork-import.test.ts` (new, 12), additions to
  `tests/unit/hard-filters.test.ts`, `tests/integration/imports.test.ts` (new, 8); `tests/integration/platform.test.ts`
  updated for the e-mail integration.

### Security findings and fixes

- `npm audit` found new production advisories: Next.js 16.4.0 (critical RCE/DoS) and zod 4.6.5 (high, memory
  exhaustion). Both were patched (`next` 16.4.5, `zod` 4.6.7).
- The profile recipient ownership check was extended to the e-mail recipient. Without it, a profile could have pointed
  at another user's recipient. Duplicating another user's profile now clears both channels.

### Verification (actual results, after the last change)

| Check                                  | Result                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Prettier, ESLint, `tsc`                | ✅ clean / exit 0 / clean                                                                                   |
| Unit tests                             | ✅ 156/156                                                                                                  |
| Integration tests                      | ✅ 70/70 (8 new in `tests/integration/imports.test.ts`)                                                     |
| `npm audit --omit=dev`                 | ✅ 0 vulnerabilities (after the next/zod patches)                                                           |
| H0 spike                               | ✅ headless `claude -p` reached the claude.ai Upwork connector (Freelancer account)                         |
| Live sync, agent part (details below)  | ⚠️ search, screen and details OK; process stopped (low memory) before `commit`                              |
| Live sync, commit/status run by hand   | ✅ 30 accepted, 0 invalid; run completed all 7 stages; re-commit created no duplicates                      |
| Playwright e2e                         | ✅ 19/19 (2026-11-07); first run caught a selector clash with the new "Token name" field, fixed in the test |
| `next build` (Turbopack, Next 16.4.5)  | ✅ compiled, 37 pages (2026-11-07)                                                                          |
| Task Scheduler, real OpenAI, real SMTP | ⏳ Not run                                                                                                  |

Live run details (dev database):

- The dev database was backed up to `E:\upwork-agent-backups\leadpilot-dev-before-phase-h.dump` before migration 0002
  was applied with `npm run db:migrate`.
- The first run of `scripts/upwork-sync.ps1` failed for two reasons, both fixed: its own permission rule (`Write(path)`
  is not valid in `--allowedTools`, now `Edit(path)`), and PowerShell turning stderr into an error.
- Second run: searched Upwork, saved 30 real jobs, screened them and fetched 8 job details. Claude Code then stopped
  the process (and the dev server) because the PC was critically low on memory, before the `commit` step.
- The `commit` and `status` steps were then run by hand with the saved files against the still-running server:
  30 accepted, 0 invalid. The import run completed all 7 stages: 30 discovered, 26 passed the hard filters, 26 scored
  by the **mock** AI, 1 qualified. No alert was sent because the test profile had no recipient. A re-commit stored no
  duplicates (still 30) and kept the client hires for the 8 detailed jobs.
- Left in the dev database: test profile "Upwork sync test" and import token "Upwork sync (local test)".

### Environment incidents

- C: had 6.9–8.5 GB free. Docker Desktop failed to start once (WSL bootstrap `0xc00000fd`); it recovered after its
  processes were killed and `wsl --shutdown` was run. The PC ran out of memory during the live sync (see above).

### Open items

- ~~Merge to `main` (developer)~~: `main` is at `fe3500c` (Phase H plus the review fixes of 2026-11-11), per `git log main`.
- ~~Run the Playwright e2e suite~~ (19/19 on 2026-11-07, `0538af8`). Still to run: an uninterrupted agent run from search to import, and an unattended Task Scheduler run.
- Live OpenAI scoring and a real SMTP e-mail: not verified.
- Decide on `UPWORK_SYNC_SCHEDULED_ALLOWED` after reading section 4.1 of Upwork's API & MCP Terms of Use (so far only
  quoted by a third party).
- The developer's Upwork account has 0 Connects, so applying to jobs is not possible yet.
- Optional clean-up: the test profile and import token in the dev database; the pre-migration dump.

## Cloudflare Tunnel deployment (`ae68cdf`, 2026-11-11, `worktree-cloudflare-deploy`)

Based on `main` `fe3500c`. Now on `main` (`main` and `origin/main` are at `7ad2c19`, which contains `ae68cdf`; checked
2026-11-14). Full write-up in `docs/deployment.md`, section "Cloudflare Tunnel" (setup, Cloudflare Access with an
import-API bypass, verification table "Cloudflare Tunnel (2026-11-11)").

### Implemented

- `docker-compose.cloudflare.yml` (used instead of `docker-compose.prod.yml`, not with it): `!reset` ports on postgres,
  web and n8n, so no port is published; `web` gets `APP_BASE_URL=https://${APP_DOMAIN}`; an internal, HTTP-only `caddy`
  (`caddy:2.11.7-alpine`); `cloudflared` (`cloudflare/cloudflared:2026.10.1`, `tunnel --no-autoupdate run`,
  `TUNNEL_TOKEN` from `CLOUDFLARE_TUNNEL_TOKEN`; Compose refuses to start without it).
- `deploy/Caddyfile.cloudflare`: `auto_https off`, `admin off`; `/api/internal/*` answered 404; HSTS `max-age=31536000`
  without `includeSubDomains`; `Server` removed; `trusted_proxies static private_ranges` with
  `client_ip_headers CF-Connecting-IP`, and `X-Forwarded-For` / `X-Real-IP` replaced with that address before
  `reverse_proxy web:3000`. Reason (stated in the file): Cloudflare appends to a client-sent `X-Forwarded-For`, so its
  first entry, which `clientIp()` reads, is spoofable.
- `src/lib/http/api.ts`: comment on `clientIp()` only, naming both Caddyfiles.
- Fix in `docker-compose.yml`: `EMAIL_PROVIDER`, `SMTP_*`, `EMAIL_FROM`, `SMTP_TIMEOUT_MS` and
  `UPWORK_SYNC_SCHEDULED_ALLOWED` were never passed to the app containers; now in the `x-app-env` anchor.
- Docs: `docs/deployment.md` "Cloudflare Tunnel"; `.env.example` (names only), `README.md`,
  `docs/{architecture,security,upwork-sync}.md`.

### Verification (actual results, as recorded in `docs/deployment.md`)

| Check                                                                                   | Result                                                                      |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `docker compose ... -f docker-compose.cloudflare.yml --profile stack config`            | ✅ valid; no service publishes a port; e-mail settings reach the containers |
| Missing `CLOUDFLARE_TUNNEL_TOKEN`                                                       | ✅ Compose refuses to start                                                 |
| `caddy validate` of `deploy/Caddyfile.cloudflare` (Caddy 2.11.7)                        | ✅                                                                          |
| Header rewrite with an echo backend (`CF-Connecting-IP` plus spoofed XFF / `X-Real-IP`) | ✅ backend saw only the `CF-Connecting-IP` value                            |
| `POST /api/internal/...` through that Caddy                                             | ✅ 404; HSTS set, `Server` removed                                          |
| `cloudflare/cloudflared:2026.10.1` runs; an invalid token is rejected                   | ✅                                                                          |

### Open items

- Not verified: a real tunnel with a real token and domain, Cloudflare Access with the import bypass, and a full stack
  image build in this mode (the development PC lacked free memory for the image build).
- ~~Merge to `main` (developer).~~ Done: on `main`.

## WhatsApp removal: e-mail is the only alert channel (`7ad2c19`, 2026-11-14)

Committed as `7ad2c19` on top of `ae68cdf`; now on `main` and `origin/main`.

### Decision (developer, 2026-11-14)

Remove all WhatsApp code, but keep the database enum value `WHATSAPP` and the WhatsApp columns so old rows still load
(comment on `notificationChannel` in `src/lib/database/schema.ts`; no migration). Keep the dormant Upwork API adapter.
This supersedes the WhatsApp parts of Phase A decision 4, Phase B decision 3, Phase B2 decisions 2, 5 and 6, and Phase
C3 decision 8.

### Implemented

- Deleted: `src/modules/notifications/{cloud-whatsapp,mock-whatsapp,webhook}.ts`, the delivery-status webhook route
  `src/app/api/webhooks/whatsapp/route.ts`, the Meta signature helper and `maskPhone` (in
  `src/lib/security/{hmac,sanitize}.ts`), the `WHATSAPP_*` variables (`src/lib/configuration/env.ts`, `.env.example`,
  `docker-compose.yml`), `docs/whatsapp.md`, `tests/unit/{cloud-whatsapp,whatsapp-webhook}.test.ts`;
  `tests/unit/whatsapp-message.test.ts` renamed to `tests/unit/lead-message.test.ts`.
- Run summary and failure alert go by e-mail to the profile's e-mail recipient (`src/modules/runs/engine/finalization.ts`,
  `buildRunSummaryEmail` in `src/modules/notifications/message.ts`).
- Recipients API and UI are e-mail only: `channel` must be `"EMAIL"` (`src/modules/notifications/recipients.ts`), so a
  WhatsApp recipient is refused with 400; old WhatsApp recipients stay stored but are hidden.
- Profile configuration drops `whatsappEnabled` / `recipientId`; configurations saved earlier still parse
  (`src/modules/profiles/config-schema.ts`).
- Integrations are `database`, `job_source`, `ai`, `email`, `n8n` (`INTEGRATIONS` in `src/modules/integrations/service.ts`);
  the test-message route is `POST /api/integrations/email/test` (any other provider gets 404).
- `database/seeds/seed.ts` no longer creates a WhatsApp recipient.
- UI pages and components, `n8n/documentation/README.md`,
  `docs/{api,architecture,database,security,testing,troubleshooting,upwork-sync}.md`, `README.md` and the
  `package.json` description updated.
- Fix: `tests/integration/setup.ts` and `playwright.config.ts` now force `EMAIL_PROVIDER=mock`. Before, a `.env` with
  `EMAIL_PROVIDER=smtp` could make the tests send real e-mail.

### Verification (as reported by the implementing session; not re-run by the tracker)

| Check                   | Result                                                |
| ----------------------- | ----------------------------------------------------- |
| Prettier, ESLint, `tsc` | ✅ clean                                              |
| Unit tests              | ✅ 148/148 (156 before; WhatsApp unit tests deleted)  |
| Integration tests       | ✅ 74/74                                              |
| `next build --webpack`  | ✅                                                    |
| Playwright e2e          | ✅ 19/19 (two selectors made exact after a first run) |
| Dev database check      | ✅ no WhatsApp recipients or notifications existed    |

### Open items

- ~~Commit the changes and record the e2e result.~~ Done 2026-11-14 (e2e 19/19).
- ~~Merge to `main` (developer).~~ Done: `main` is at `7ad2c19`.
- The `WHATSAPP` enum value, the phone column and the `WHATSAPP` column defaults stay in the schema by decision.

## CI/CD: GitHub Actions with auto-deploy through Cloudflare Tunnel (`a6f76ba`, 2026-11-14, branch `ci-cd`)

Based on `main` `7ad2c19`. **Not pushed and not merged.** Full write-up in `docs/deployment.md`, section "CI/CD"
(one-time setup, cost table, rollback, troubleshooting, verification table "CI/CD (2026-11-14)").

### Decisions (developer, 2026-11-14, as stated in the update request and the commit)

1. Production is a Linux VPS running the existing Docker Compose stack behind Cloudflare Tunnel. Cloudflare
   Workers/Pages was rejected: it cannot run Postgres or n8n, and argon2/nodemailer would need a rewrite.
2. Auto-deploy on every push to `main`, only after every check passes, and only when the repository variable
   `DEPLOY_ENABLED` is `true`.
3. Deploy SSH goes through a separate, host-level `cloudflared` tunnel plus a Cloudflare Access service token; the
   deploy key's `authorized_keys` entry forces `scripts/deploy.sh`.
4. No application secrets in GitHub: it holds only deploy credentials (SSH key, known hosts, Access service token).

### Implemented

- `.github/workflows/ci.yml`: runs on pull requests, pushes and `workflow_dispatch`; jobs `quality` (format, lint,
  types, unit tests), `integration` and `e2e` (Postgres service containers, throwaway secrets, mock providers; Playwright
  traces uploaded on failure), `build` (production build and `docker compose config` validation), and `deploy`
  (`needs` all four; `if` push to `refs/heads/main` and `vars.DEPLOY_ENABLED == 'true'`). Actions pinned to SHAs,
  `cloudflared` download checksum-verified, `permissions: contents: read`, SSH material removed in an `always()` step.
  Deploy inputs: variable `DEPLOY_SSH_HOST`; secrets `DEPLOY_SSH_KEY`, `SSH_KNOWN_HOSTS`, `CF_ACCESS_CLIENT_ID`,
  `CF_ACCESS_CLIENT_SECRET` (names only).
- `scripts/deploy.sh`: forced-command deploy on the server. Accepts only a 40-hex SHA that is on `origin/main`, takes a
  lock, refuses when tracked files are edited, backs up the database, checks out the commit, rebuilds and restarts the
  stack (migrations through the `migrate` service), waits until every service is healthy (timeout
  `DEPLOY_HEALTH_TIMEOUT`, default 300 s), writes `.deployed-sha`, and prints diagnostics on failure. Expects the
  server's `.env` to set `COMPOSE_FILE` and `COMPOSE_PROFILES`.
- `.gitignore` and `.dockerignore`: `.deployed-sha`, `.deploy.lock`.
- `eslint.config.mjs`: ignores `.claude/worktrees/**` (local lint was scanning every worktree).
- Docs: `docs/deployment.md` (new "CI/CD" section), `docs/testing.md`, `docs/security.md`, `README.md`.

### Verification (2026-11-14, local; reported by the implementing session, not re-run by the tracker)

| Check                                                                                                    | Result                                                                     |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `actionlint` 1.7.7 on the workflow; `shellcheck` 0.10.0 on `scripts/deploy.sh`                           | ✅ clean                                                                   |
| `deploy.sh` in a Debian 12 container with stubbed `docker`: every refusal and failure path, success path | ✅ refusals changed nothing; failures exit 1 with diagnostics              |
| `docker compose config` for base, prod and cloudflare files                                              | ✅                                                                         |
| CI-equivalent: `format:check`, `lint`, `typecheck`                                                       | ✅ clean                                                                   |
| CI-equivalent: unit / integration / e2e                                                                  | ✅ 148/148, 74/74, 19/19 (fresh `postgres:16.6`, workflow's throwaway env) |
| `npm run build`                                                                                          | ✅                                                                         |

### Not verified

- A run on GitHub's runners.
- A real deploy over the SSH tunnel and Access service token (the developer has no server or domain yet).
- `scripts/deploy.sh` against a real Docker stack on a Linux server.

### Open items

- Push `ci-cd` and open a PR; the first GitHub run is the first real test of the workflow (developer).
- Provision the VPS, domain, tunnels and Access service token, then set `DEPLOY_ENABLED` (developer).

## Deployment-readiness review fixes (`b3191c0`, 2026-11-14, branch `ci-cd`)

On top of `a6f76ba`. **Not pushed and not merged.** A read-only deployment-readiness review found five issues; all
were fixed in this commit.

### Decision (developer, 2026-11-14)

- Production with mock AI or e-mail providers must refuse to start (rather than warn), unless
  `ALLOW_MOCK_PROVIDERS=true` is set deliberately. Reason (commit message): a missing setting must fail the health check
  instead of silently producing fake scores and unsent alerts.

### Implemented

1. Versions: Postgres image `16.6-alpine` → `16.16-alpine` (`docker-compose.yml`, both CI service containers; the
   commit cites 10 patch releases of security fixes); Node `22.23.3` → `22.23.5` (`Dockerfile` `NODE_IMAGE`, CI
   `NODE_VERSION`); `next` 16.4.6, `react`/`react-dom` 19.3.1, `nodemailer` 10.5.0 (`package.json`, `package-lock.json`).
2. Mock-provider guard: `src/lib/configuration/env.ts` adds `ALLOW_MOCK_PROVIDERS` (default `false`) and a
   `superRefine` that rejects `AI_PROVIDER=mock` or `EMAIL_PROVIDER=mock` when `NODE_ENV=production`; `env()` then
   throws "Invalid environment configuration: ...". Passed to containers in the `x-app-env` anchor
   (`docker-compose.yml`, default `false`), documented in `.env.example` (name and purpose only); `playwright.config.ts`
   sets it to `true` for the production-build e2e server. New unit tests: `tests/unit/env.test.ts`.
3. `scripts/deploy.sh` reordered: check out the commit → `docker compose build` (a failed build leaves the old stack
   serving) → wait for `RUNNING` runs (`wait_for_running_runs`, limit `DEPLOY_RUN_WAIT_SECONDS`, default 600 s, polls
   every 10 s; after the limit it logs a warning and deploys anyway; if the count cannot be read it does not wait) →
   back up → `docker compose up --detach --remove-orphans` → health wait. Reason (script comment): restarting `web`
   stops a run in progress, which then needs its lease to expire and a manual Resume.
4. CI `build` job also builds the `runner` and `migrator` Docker images (not pushed); timeout 15 → 25 min.
5. `deploy/Caddyfile.cloudflare` sets `header_up X-Forwarded-Proto https`; `docs/deployment.md` requires Cloudflare
   "Always Use HTTPS" (the Secure cookie and CSRF origin check need https).
   Finding: the app's login redirects are relative, so this header is defence-in-depth only.

- Docs: `docs/deployment.md`, `docs/security.md`, `docs/testing.md`, `.env.example`.

### Verification (2026-11-14, local; reported by the implementing session, not re-run by the tracker)

| Check                                                                                 | Result                                             |
| ------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `format:check`, `lint`, `typecheck`                                                   | ✅ clean                                           |
| Unit / integration / e2e (on `postgres:16.16-alpine`)                                 | ✅ 153/153 (148 + new env tests), 74/74, 19/19     |
| `docker build` of `runner` and `migrator` targets                                     | ✅                                                 |
| Real `web` image: mock providers without the flag                                     | ✅ health 500 with the clear configuration message |
| Real `web` image: with `ALLOW_MOCK_PROVIDERS=true`, or with real providers configured | ✅ health 200                                      |
| Caddy `X-Forwarded-Proto` header test                                                 | ✅                                                 |
| `deploy.sh` container harness (stubbed `docker`), including the new run-wait cases    | ✅                                                 |
| `shellcheck`, `actionlint`                                                            | ✅ clean                                           |

### Not verified

- A run on GitHub's runners (including the new Docker image build step).
- A real deploy (no server or domain yet).

### Open items

- Same as the CI/CD section: push `ci-cd`, open a PR, provision the server and set `DEPLOY_ENABLED` (developer).
- When the stack first goes live without OpenAI/SMTP credentials, `ALLOW_MOCK_PROVIDERS=true` must be set in the
  server's `.env`, or the app will fail its health check by design.

## Cloud routine sync: Upwork sync from a Claude Code on the web routine (2026-11-14, branch `cloud-routine-sync`)

Worktree `.claude/worktrees/cloud-routine-sync`, based on `ci-cd` (`9f9bc24`). Committed on `cloud-routine-sync`. Full write-up in
`docs/upwork-sync.md`, section "Running the sync in the cloud (planned production setup)".

### Decision (developer, 2026-11-14, as stated in the update request)

1. In production the Upwork sync runs as a Claude Code on the web scheduled cloud routine (hourly,
   `/upwork-sync --scheduled`, using the Upwork connector from the developer's claude.ai account). It calls
   LeadPilot's public import API through Cloudflare Tunnel with a dedicated import token. Claude Code CLI is **not**
   installed on the VPS.
2. The long-term alternative stays the official Upwork API key (provider still blocked).

### Implemented

- `scripts/leadpilot-import.mjs`: `import "dotenv/config"` replaced by Node's built-in `process.loadEnvFile(".env")`,
  called only when `.env` exists, so the script runs without `npm install` in a cloud sandbox. Variables already in
  the environment win over `.env`.
- `scripts/lib/leadpilot-url.mjs` (+ `leadpilot-url.d.mts`): `resolveLeadPilotUrl` validates `LEADPILOT_URL` before
  the token is sent: `https://` required except for `localhost`, `127.0.0.1`, `[::1]`; embedded credentials and other
  schemes refused; trailing slashes stripped. Default stays `http://localhost:3000`.
- `tests/unit/leadpilot-url.test.ts`: new unit tests for the validator.
- Docs: `docs/upwork-sync.md` (new cloud section), `docs/deployment.md`, `docs/security.md`.

### Verification (2026-11-14; reported by the implementing session, not re-run by the tracker)

| Check                                            | Result                                   |
| ------------------------------------------------ | ---------------------------------------- |
| Unit tests                                       | ✅ 15 files, 152/152 (148 before)        |
| ESLint, `tsc`                                    | ✅ clean; Prettier applied               |
| Manual: `LEADPILOT_URL=http://leads.example.com` | ✅ refused before any request            |
| Manual: run in a folder with no `node_modules`   | ✅ runs                                  |
| Manual: environment variable vs `.env`           | ✅ environment variable overrides `.env` |

Integration, e2e and build were not reported as re-run for this change.

### Not verified

- Whether a cloud routine can use the claude.ai Upwork connector and reach the LeadPilot domain (no public deployment
  yet).
- The routine itself: not created.
- Blockers found 2026-11-14 while preparing a one-off test routine: the Upwork connector is **not** in the claude.ai
  connector list that routines can use (only Claude-Docs, Canva, Zoho-Projects, bvk, Zoho-CRM), and GitHub is not
  connected to the Claude account, so the cloud cannot clone the repository. No test routine was created.

### Open items

- Decide `UPWORK_SYNC_SCHEDULED_ALLOWED` (developer).
- Connect Upwork at claude.ai/customize/connectors and GitHub (`/web-setup` or claude.ai/connect-github), then run
  the one-off connector test (developer).
- After the VPS and tunnel exist: create the routine, issue a dedicated import token, test a scheduled run end to end.

## Production data: first search profile (2026-11-17, no code change)

Created in production (`https://leads.peepalx.com`) from the logged-in admin's browser session with
`POST /api/profiles`, then made default with `POST /api/profiles/<id>/default`. It is the first profile in production.
The payload was validated locally against `createProfileSchema` before sending.

- Profile `1e6f314d-5799-48c3-961b-2bad09dc9ace`, "Zoho – All Products & Development", version 1, default.
- 16 Upwork search keywords (Zoho products, Deluge, ERP, manufacturing, developer); keyword coverage rule off.
- 9 required Zoho skills in ANY mode (a job must clearly mention Zoho); optional skills include Deluge, automation,
  ERP, API integrations, full stack, JS, Node, React.
- Job type BOTH with no fixed or hourly minimum (budget check skipped); `maxJobsToEvaluate` 60.
- Upwork sync enabled, every 1 hour, 08:00–22:00 UTC.
- Client, AI scoring (min score 75) and notification settings are app defaults; e-mail alerts off because production
  has no e-mail recipient yet.

Not verified: an actual hourly sync run for this profile. Open: add an e-mail recipient, then enable alerts (developer).

## Codebase cleanup (`0e7b6cd`, 2026-11-17, branch `chore/codebase-cleanup`, not pushed or merged)

- Dead-code scan with the TypeScript language service: no unreferenced source files. Removed 11 exports with zero
  references (`StageStatus`, `ACTIVE_RUN_STATUSES`, `ProfileConfigInput`, `SourceUnavailableError`, `Dimension`,
  `JobListItem`, `LeadListItem`, `stageIsComplete`, `isCancelRequested`, the `NotificationChannel` type, the `Skeleton`
  component) across 8 files under `src/` (34 lines deleted). No behaviour change.
- Folder structure (`src/app`, `components`, `lib`, `modules`) reviewed and kept as is.
- Deliberately kept: WhatsApp backward-compatibility code (old stored records and configs; removal needs a DB
  migration), Docker/Caddy/n8n files (documented self-hosting path), `.agents/skills` (managed by `skills-lock.json`).
- Housekeeping: deleted 14 merged, clean worktrees under `.claude/worktrees` and 18 merged local branches
  (`cloud-routine-sync`'s code was already in `main` via rebased commits). Left: locked worktree `pending-fixes`
  (branch `worktree-pending-fixes`), the folder `.claude/worktrees/cloudflare-deploy` (held open by another process),
  and the remote branches `ci-cd`, `cloud-routine-sync`, `worktree-cloudflare-deploy`, `worktree-pending-fixes` on origin.
- Verification (reported by the implementing session, not re-run by the tracker): typecheck, lint, prettier clean;
  172 unit and 81 integration tests pass; production build succeeds. E2e not reported.

Open: push and merge the branch (developer).

## Rich Upwork job and client data (`bfaae80`, 2026-11-17, branch `feat/rich-job-data`, not pushed or merged)

Branched from `chore/codebase-cleanup`; neither branch is pushed or merged to `main`.

### Decisions (taken with the developer, 2026-11-17, as stated in the update request)

- Fetch job details for every job that passes the filters (not only a top subset).
- Store free text (reviews, work history, other open jobs) but never send it to the AI.
- Model: a separate `clients` table plus new columns on `jobs`.
- Show the new data on the job detail page and in the AI prompt; not in e-mails and not as new profile filters.

### Implemented

- Database: `database/migrations/0003_rich_job_data.sql` (schema in `src/lib/database/schema.ts`). New `clients`
  table keyed by source + Upwork client company id (location, time zone, rating, reviews, spend, hires, hire rate,
  hours paid, active contracts, jobs posted/open, plus up to 5 recent reviews, work-history items and other open jobs;
  comments capped at 2,000 chars). New `jobs` columns: subcategory, experience level, duration, workload, freelancers
  to hire, proposals tier, Connects, featured, hiring funnel, status, preferred qualifications, `details_fetched_at`,
  `client_id`. The migration backfills job columns from older imports' `source_metadata`; clients cannot be backfilled.
- Import: agent allowlist `scripts/lib/import-payload.mjs` and server zod contract
  `src/modules/job-sources/upwork-import/normalize.ts` extended; signed attachment links (temporary S3 credentials)
  are dropped. New `src/modules/clients/repository.ts`; `src/modules/imports/service.ts`, `src/modules/jobs/repository.ts` updated.
- Detail calls: all screened-in jobs, cap raised 15 -> 40 per sync, re-fetched when older than 24 h.
- AI: `src/modules/ai/prompts/v1.ts` renamed to `v2.ts`, `PROMPT_VERSION` `lead-eval-v2`; adds client numbers and
  posting terms/activity.
- UI: Posting details panel on `src/app/(app)/jobs/[id]/page.tsx`, new `src/components/jobs/client-card.tsx`
  (plain-text rendering); `Facts` moved to `src/components/ui/facts.tsx`.
- Docs: `docs/architecture.md`, `docs/database.md`, `docs/security.md`, `docs/upwork-sync.md`.

### Bug fixed

- Hourly budgets from search results with an en dash (`10.00–20.00/hr`) were parsed as unknown; both dash forms are
  now read, and the detail call's hourly terms are preferred.

### Verification (reported by the implementing session, not re-run by the tracker)

- Typecheck, lint, prettier clean; 184 unit tests (20 files) and 84 integration tests (11 files) pass; production build succeeds.
- Live local test: real recorded Upwork responses imported through `scripts/leadpilot-import.mjs` (screen + commit)
  into the local app; job stored with posting details and a linked client row; hourly range parsed; no signed links stored.
- Not verified: e2e browser tests not run; the job page was checked by a server-render unit test
  (`tests/unit/client-card.test.ts`), not in a browser (browser automation failed).

### Incident during the session

- Deleting old git worktree folders on Windows followed a `node_modules` junction and deleted part of the main
  `node_modules`; restored with `npm install` (lockfile unchanged). The local `next dev` on :3001 stopped and was restarted.

### Open items

- Push and merge `chore/codebase-cleanup` and `feat/rich-job-data` (developer).
- Production applies migration 0003 on deploy (`MIGRATE_ON_START`); confirm it ran.
- Verify the next production hourly run fills `clients` rows and still produces qualified leads and e-mails.
- AI scores will shift slightly with prompt v2.

## Sync windows and schedule UI (`6b8845b`, 2026-11-19, branch `feat/sync-schedule`, not pushed or merged)

Branched from `feat/rich-job-data` (`8b3a0fb`). Chain: `chore/codebase-cleanup` -> `feat/rich-job-data` ->
`feat/sync-schedule`; none of the three is pushed or merged to `main`.

### Decisions (developer, 2026-11-18/19, as stated in the update request)

- Sync every 4 h around the clock, no gaps; skip previously seen jobs completely; one e-mail per new qualified job.
- The Claude cloud routine wakes hourly; each profile's UI interval (1, 2 or 4 h, never under 1 h) decides whether it syncs.

### Implemented

- Sync windows: `sync_state.window_end` (`database/migrations/0004_sync_windows.sql`, backfilled from `last_synced_at`
  for OK/PARTIAL; schema in `src/lib/database/schema.ts`). The import context gives each due profile a window starting
  at `window_end` minus a 30 min overlap, or one interval back if never synced, at most 24 h back. Only OK/PARTIAL
  results with `--window-end` move it; ERROR does not, so a failed window is rescanned.
- Screen and commit (`src/modules/imports/service.ts`) drop jobs this profile already processed (per profile, via
  `run_jobs`) and jobs posted before the window; commit returns `alreadySeen` / `outsideWindow` and
  `NOTHING_TO_IMPORT` when nothing is new. The 24 h detail re-fetch rule from `bfaae80` was removed.
- Skill and script (`.claude/skills/upwork-sync/SKILL.md`, `scripts/leadpilot-import.mjs`): `smart_search` with full
  from/to timestamps, stop paging at older jobs, report `--window-end`.
- Schedule UI: interval is a 1/2/4 h select (`src/modules/profiles/config-schema.ts`, `schema.ts`; saves of other
  values are refused, older versions still load); default every 4 h, 00:00-23:59 UTC. New
  `src/components/profiles/sync-schedule.tsx` panel on the profile page (interval, last sync with status and error,
  scanned up to, next sync, stale warning when more than 75 min past due) and a sync line on the profiles list.
  Pure functions `nextSyncAt`, `syncIsStale`, `buildSyncOverview` in `src/modules/imports/schedule.ts`;
  owner-scoped `listSyncOverviews` in `src/modules/imports/service.ts`.
- Docs: `docs/api.md`, `docs/database.md`, `docs/upwork-sync.md`, `docs/PENDING.md`.

### Bug fixed

- `defaultProfileConfig()` and the config schema default shared one `upworkSync` object with `DEFAULT_SEARCH_CONFIG`,
  so changing one profile's schedule changed the default; both now return fresh copies.

### Found during the session

- The Claude cloud routine "LeadPilot Upwork sync (hourly)" is **disabled** with cron `18 */4 * * *`, so no syncs are
  running. Planned, not done: set cron `18 * * * *` and enable it, after deploy and with developer confirmation
  (recorded in `docs/PENDING.md`).

### Verification (reported by the implementing session, not re-run by the tracker)

- Typecheck, lint, prettier clean; 194 unit tests (21 files) and 86 integration tests (11 files) pass.
- Production build passes with `next build --webpack`; the Turbopack build failed only because the worktree's
  `node_modules` is a junction outside the project root.
- Not verified: e2e browser tests not run; the UI was checked by server-render unit tests, not in a browser.

### Open items

- Push and merge the three branches (developer).
- Deploy; migrations 0003 and 0004 apply on start.
- Then set the Zoho profile to every 4 h, 00:00-23:59 UTC (it is currently every 1 h, 08:00-22:00 UTC), and set the
  routine to hourly and enable it.
- Verify the first production runs (windows advance, no duplicate jobs, e-mails only for new qualified jobs).

## App-wide sync scheduler and a single active profile (`6e0f0d5`, 2026-11-21, branch `feat/scheduler-active-profile`, not pushed or merged)

Branched from `feat/sync-schedule` (`b798f2f`). Chain: `chore/codebase-cleanup` -> `feat/rich-job-data` ->
`feat/sync-schedule` -> `feat/scheduler-active-profile`; none is pushed or merged to `main`.

### Decisions (developer, 2026-11-20/21, as stated in the update request)

- One scheduler per user (not per profile) that stays as set until changed; intervals 1, 2, 3, 4, 6, 8, 12 or 24 h.
- "Default" is merged into "Active". Only the active profile is synced and receives imports; inactive profiles can
  still be run by hand.

### Implemented

- Scheduler: table `sync_schedules` (`owner_user_id` PK, `enabled`, `every_hours` with a CHECK on the 8 steps,
  `active_from`/`active_to` HH:MM CHECK, `timezone`, `updated_by`; `src/lib/database/schema.ts`). With no row the
  default is on, every 4 h, 00:00-23:59, UTC. `src/modules/scheduler/{schema,service}.ts`;
  `GET/PUT /api/sync-schedule` (`src/app/api/sync-schedule/route.ts`; VIEWER reads, OPERATOR saves, audited
  `scheduler.update`); Settings > Sync scheduler form (`src/components/settings/sync-scheduler.tsx`).
- `src/modules/imports/schedule.ts`: `syncDue`, `nextSyncAt`, `syncIsStale`, `scanWindow` take a `SyncTarget`
  (`{schedule, active, keywords}`).
- Per-profile `search.upworkSync` fields removed from the editor (`src/components/profiles/profile-editor.tsx`) but
  kept in stored configs (no longer read). Version-diff labels for them read "(old per-profile setting)"
  (`src/modules/profiles/diff.ts`) so history stays readable; deviation from the plan, which said to remove them.
- Active profile: `search_profiles.active` exclusive per owner (partial unique index
  `profiles_one_active_per_owner_uq`), `is_default` dropped. `setActive` and `POST /api/profiles/:id/activate`
  (audit `profile.activate`) replace `setDefault` and `/default` (route deleted); per-owner advisory transaction lock
  (`src/modules/profiles/service.ts`). New profile is active only if none is; duplicates start inactive; archiving
  the active one leaves none; restore comes back inactive.
- Imports (`src/modules/imports/service.ts`): context lists only the active profile; imports to an inactive profile
  are refused with 409. Manual runs allowed for inactive profiles; Run page and launcher list all non-archived
  profiles marked (active)/(inactive); profile list and page show an Active badge and the sync line.
- Migration `database/migrations/0005_scheduler_and_active_profile.sql`: copies each owner's kept profile
  (non-archived default, else most recently updated) `upworkSync` settings into `sync_schedules`, interval rounded
  up to the next step (e.g. 5 -> 6); keeps only that profile active; then creates the unique index and drops
  `is_default`.
- Also changed: seed, skill `.claude/skills/upwork-sync/SKILL.md`, `README.md`, `docs/api.md`, `docs/database.md`,
  `docs/upwork-sync.md`; tests in `tests/unit/sync-schedule.test.ts`, `tests/unit/upwork-import.test.ts`,
  `tests/integration/profiles.test.ts`, `tests/integration/imports.test.ts`.

### Verification (reported by the implementing session, not re-run by the tracker)

- Typecheck, lint, prettier clean; 198 unit tests (21 files) pass.
- Integration: 90 tests in 11 files; full run 89 passed, 1 failed (wrong expected status code in a new test). The
  test was fixed and that file re-run: 14/14 pass. The full integration suite was not re-run after this fix.
- Production build passes with `next build --webpack`.
- Not verified: e2e browser tests not run; UI checked by server-render unit tests only. The local dev database was
  not migrated (the main checkout still runs older code on it).
- Environment: Docker Desktop had stopped and was restarted for the integration tests; Postgres came back healthy.

### Open items

- Push and merge the four branches (developer).
- Deploy; migrations 0003, 0004 and 0005 apply on start.
- Check that Settings > Sync scheduler shows the timing migrated from the Zoho profile; set it to every 4 h,
  00:00-23:59 if wanted.
- Enable the Claude cloud routine hourly (cron `18 * * * *`), with developer confirmation.
- Verify the first production runs.

## Upwork hunting checklist rules (`44d1079`, 2026-11-21, branch `feat/hunting-rules`, not pushed or merged)

Branched from `feat/scheduler-active-profile` (`a78573f`). Chain: `chore/codebase-cleanup` -> `feat/rich-job-data` ->
`feat/sync-schedule` -> `feat/scheduler-active-profile` -> `feat/hunting-rules`; none is pushed or merged. Source: the
team's "How to find and hunt jobs on Upwork" checklist, shared by the developer.

### Decisions (developer, as stated in the update request)

- Competition checks reject, with editable thresholds: proposals at most the "10 to 15" band, interviewing at most 3,
  invites at most 10; a posting where the client already hired always rejects.
- Preferred countries (USA, Canada, Australia, UK, European countries) boost the score instead of rejecting.
- Client hire rate is a hard rule, minimum 50%; unknown follows `unknownClientDataPolicy` (default NEEDS_REVIEW).

### Implemented

- Profile config (`src/modules/profiles/config-schema.ts`): `competition{maxProposalsTier, maxInterviewing,
maxInvitesSent, rejectIfHired}`, `client.minHireRatePercent`, `client.preferredCountries` (USA, Canada, Australia,
  UK, EU27, Switzerland, Norway, Iceland), `ai.preferredCountryBonus` (default 5, range 0-20). Defaults apply to older
  stored profiles, so the production Zoho profile gets the rules switched on. No migration.
- Hard rules (`src/modules/qualification/hard-filters.ts`): ALREADY_HIRED, PROPOSALS, INTERVIEWING, INVITES (unknown
  counts pass; screened at import from search data, so no job-detail call is spent), CLIENT_HIRE_RATE (run stage; the
  filtering stage now loads the client record, `src/modules/runs/engine/filtering.ts`).
- Score = min(100, weighted + bonus) (`src/modules/qualification/scoring.ts`); the bonus is stored in the
  qualification evidence (`priorityCountry`, `priorityBonus`) and shown on the job page
  (`src/app/(app)/jobs/[id]/page.tsx`).
- Lead e-mail adds Client and Competition rows (`src/modules/notifications/message.ts`).
- Profile editor: Client tab (hire rate, priority countries, Competition block), AI tab (bonus); summary and diff
  labels (`src/components/profiles/profile-{editor,summary}.tsx`, `src/modules/profiles/diff.ts`).
- Demo mock source builds a client record with hire rate 70% so the demo still produces leads
  (`src/modules/job-sources/mock-{provider,fixtures}.ts`).
- Tests: `tests/unit/hunting-rules.test.ts` (new), `tests/integration/imports.test.ts`, `tests/fixtures/jobs.ts`. Docs:
  `README.md`, `docs/architecture.md`, `docs/upwork-sync.md`.

### Behaviour change to note

- With the default policy, an Upwork job imported without its full details (no client record, e.g. when detail calls
  were throttled) now goes to NEEDS_REVIEW instead of AI scoring, because its hire rate is unknown.

### Verification (reported by the implementing session, not re-run by the tracker)

- Unit: 210 tests (22 files) pass. Integration: 94 tests (11 files) pass in a full run after the last code change.
- Typecheck, lint, prettier clean. One lint run overlapped with the build and scanned the build output (thousands of
  findings); lint re-run alone was clean.
- Production build passes with `next build --webpack`.
- Not verified: e2e browser tests not run; UI not checked in a browser.

### Open items

- Push and merge the five branches (developer).
- Deploy; migrations 0003, 0004 and 0005 apply on start.
- Review the new rule defaults on the live Zoho profile.
- Enable the Claude cloud routine hourly, with developer confirmation.
- Verify the first production runs.

## Cleanup Phase A (`bf21b44`..`6c96f4c`, 2026-11-21, branch `chore/cleanup-and-review`, not pushed or merged)

Branched from `feat/hunting-rules` (`8ada36c`). Chain: `chore/codebase-cleanup` -> `feat/rich-job-data` ->
`feat/sync-schedule` -> `feat/scheduler-active-profile` -> `feat/hunting-rules` -> `chore/cleanup-and-review`; none is
pushed, merged or deployed. Seven commits; reasons below are taken from the commit messages.

### Implemented

- `bf21b44` Remove n8n: runs always execute in-process (as in production). Removed the n8n executor option and webhook
  dispatch, `RUN_EXECUTOR` / `N8N_*` / `INTERNAL_API_SECRET`, the signed `/api/internal/runs/*` routes and the
  `internalRoute` wrapper (`src/lib/http/api.ts`), `src/lib/security/hmac.ts` (only n8n used it), the n8n integration
  check and card, the `n8n/` folder (workflow and docs), the lease guard only those routes called, and their tests
  (`tests/unit/n8n-workflow.test.ts` deleted; the engine lease test now calls the engine directly).
  `agent_runs.executor` is still written (`"inprocess"`); snapshots read older values such as `"n8n"` tolerantly
  (`src/modules/runs/snapshot.ts`).
- `91c9789` Remove the self-hosting stack: Compose web/migrate/Caddy/n8n services, `docker-compose.prod.yml`,
  `docker-compose.cloudflare.yml`, `deploy/Caddyfile*`, `scripts/deploy.sh`, `backup-db.sh`, `restore-db.sh`, the
  Dockerfile migrator stage and the CI SSH deploy job. Kept: `Dockerfile` (Render builds it) and `docker-compose.yml`
  with only the local Postgres; CI builds the image and validates the compose file. The client-IP comment no longer
  claims Caddy protects `X-Forwarded-For`.
- `c4ee6e3` Remove the unbuilt Upwork API job source (`src/modules/job-sources/upwork-provider.ts`, a placeholder that
  always reported "not authorized"), `JOB_SOURCE_PROVIDER=upwork`, `UPWORK_CLIENT_ID` / `UPWORK_CLIENT_SECRET` /
  `UPWORK_JOB_SEARCH_SCOPE_CONFIRMED`, the reserved `JOB_SOURCE_API_BASE_URL` / `JOB_SOURCE_API_KEY`, and the
  Integrations text about an API key. `docs/upwork-access.md` is now a short future-option note.
- `c59833b` Remove `scripts/upwork-sync.ps1` (PC / Task Scheduler sync) and its `logs/` ignore rule; the Claude cloud
  routine is the only scheduler. `.upwork-sync/` stays (the routine uses it).
- `f0339ad` Remove WhatsApp leftovers. Migration `database/migrations/0006_remove_whatsapp.sql`: deletes WhatsApp
  notifications (and their attempts) and recipients, maps `DELIVERED`/`READ` to `SENT`, deletes the `whatsapp` and
  `n8n` `integration_status` rows, recreates `notification_channel` as `EMAIL` only and `notification_status` without
  `DELIVERED`/`READ`, drops `recipients_owner_phone_uq` and the address check, makes `email` NOT NULL, drops
  `phone_e164`, `delivered_at`, `read_at`. Code (schema, recipients, notifications, transitions, dashboard, jobs and run
  counters, UI) is e-mail only; three raw-SQL filters were updated so they do not fail once the enum values are gone.
  Audit actor `WEBHOOK` kept for old entries, labelled "Webhook (old)" (`src/components/audit/audit-table.tsx:62`); new
  code cannot write it.
- `bb0494b` Fake providers are test-only: `AI_PROVIDER`, `JOB_SOURCE_PROVIDER`, `MOCK_SOURCE_SCENARIO`,
  `ALLOW_MOCK_PROVIDERS` removed; `EMAIL_PROVIDER` is `smtp` (default) or `brevo` (`src/lib/configuration/env.ts:39`).
  The app always uses the import source, OpenAI and real e-mail; an unconfigured one reports `NOT_CONFIGURED`. Fakes
  moved to `tests/fakes/` (including the mock source the hunting-rules section mentions). Integration tests install
  them in setup; e2e sets `E2E_FAKE_PROVIDERS=1`, which `src/instrumentation.ts` refuses unless `APP_BASE_URL` is a
  localhost address (`tests/unit/instrumentation.test.ts`). Demo banner and "Mock source" / "(mock)" labels removed.
- `d80d2ca` and `6c96f4c` Docs: README, architecture, API, database, security, testing, troubleshooting, Upwork sync,
  `docs/PENDING.md` (also records that scheduled syncing was allowed on 2026-11-17); `docs/deployment.md` rewritten
  around Render + Neon, local Postgres, CI and `pg_dump` backups. `6c96f4c` corrects the start-up failure description:
  when the instrumentation hook throws (failed migration or the `E2E_FAKE_PROVIDERS` guard), the server stays up and
  answers every request, including `/api/health`, with an error; still fail-closed (Render keeps the previous version).

### Verification (reported by the implementing session, not re-run by the tracker)

- Typecheck, lint, prettier clean. Unit 199/199; integration 91/91.
- E2E (Playwright) 19/19, run before the final comment/test-only commits.
- Production Docker image builds; `docker compose config` valid.
- `E2E_FAKE_PROVIDERS` guard checked against the production image: every request, including `/api/health`, errors.

### Open items

- Before deploying `0006`: check the production database read-only for WhatsApp rows (not done yet).
- Phase B (area reviews): done, see the next section. Phase C of the cleanup: not started.
- Push, merge and deploy the branch chain (needs the developer's OK).
- Re-enable the Claude cloud routine (needs the developer's OK).
- Open from `91c9789`: whether Render protects `X-Forwarded-For` (for the client-IP rate limit), for the security review.

## Cleanup Phase B (2026-11-21): area-by-area review (`13da365`..`2d499af`, branch `chore/cleanup-and-review`, not pushed or merged)

Commits after `f452ac5`, one per review area, in commit order. Reasons are taken from the commit messages.

### Implemented

- `13da365` Area 1, auth: logout now clears the production `__Host-` session cookie with the attributes it was set with
  (browsers ignored the old Set-Cookie without Secure/Path, so the stale cookie stayed; the server session was already
  deleted). Request bodies are measured in bytes after reading, since Content-Length can be missing
  (`src/lib/http/api.ts`). Stale webhook/n8n comments and the unused `INTEGRATION_NOT_CONFIGURED` code removed.
- `ddedd9c` Area 2, profiles: an unchanged save no longer creates a new version (JSONB reorders keys, so the JSON-text
  comparison never matched; parsed configurations are compared now). The old per-profile sync switch no longer blocks
  saving a profile without keywords. A profile whose saved recipient was archived or lost opt-in can be saved again (the
  editor starts from "No recipient" and explains why; `src/components/profiles/recipient-options.ts`). Admins are
  offered only the profile owner's recipients (only those are accepted). The dashboard counts active (synced) profiles.
- `5763889` Area 3, sync: a successful sync counts from its window end, not from when the status report arrived (that
  turned "every hour" into every two). Concurrent status reports can no longer move the window or last-sync time
  backwards. The window cap is 26 h (24 h removed the 30-minute overlap for daily syncs). An import run claims at most
  500 staged jobs, oldest first (discovery links at most 500; the rest were marked consumed and never processed); the
  rest go to the follow-up run. `upwork-sync` skill: a keyword that hits the page limit is reported PARTIAL instead of
  a silent OK, and unsafe job ids are skipped before being used as file names. `scripts/leadpilot-import.mjs` refuses
  redirects so the token is never forwarded.
- `3c65301` Area 6, leads: "Any status" now really shows every decision (the page sent no filter and `listLeads`
  defaulted to QUALIFIED); `any` is a real filter value for the page, `GET /api/leads` and the CSV export. With a
  profile filter, alert status and the "notified" flag only consider that profile's alerts. Client spend on the job
  page is shown in USD (Upwork reports it in USD).
- `e8165ec` Area 4, runs: a runner that finds the lease held by another runner stops and leaves the run to it (it used
  to retry and then mark the run FAILED while the other runner was working). OpenAI refusals (400/401/403/404/422) stop
  after the first attempt (kind `REJECTED`) instead of being retried for every job; rate limits back off 2 s, 4 s (max
  8 s). Unreadable client rating or spend counts as unknown (the profile's unknown-data policy applies) instead of 0;
  client country is trimmed. Dead code from the n8n removal (`EXECUTOR_UNAVAILABLE` branches, FAILED import status
  path, its test and error code) removed.
- `e0e28a8` Area 5, notifications: a SENDING alert older than 10 minutes (process died during a manual retry) is
  treated as "delivery unknown" and can be retried after the 15-minute wait with the "not received" confirmation. A
  manual retry that gets a temporary refusal now ends FAILED_PERMANENT (FAILED_RETRYABLE on a finished run waited for an
  automatic retry that never comes). Brevo 502/504 is treated as uncertain (never resent automatically); an accepted
  send without a Brevo message id gets a unique fallback id (the column is unique). Recipient e-mail is trimmed before
  the format check. Unreachable WhatsApp branch removed.
- `f7e0649` Area 8, database: a remote database URL with `sslmode=require`/`prefer`/`allow` is upgraded to
  `verify-full` (postgres.js turned `require` into `rejectUnauthorized: false`, so the certificate was not checked);
  local URLs unchanged (`src/lib/database/url.ts`, tests in `tests/unit/database-url.test.ts`). Docs and comment
  corrected: a failed migration exits the process; rollback past `0005`/`0006` needs a database restore. Migration
  `0005` (not yet in production) no longer aborts on a non-boolean stored sync switch. This replaces the start-up
  failure description recorded in Cleanup Phase A (`6c96f4c`).
- `2d499af` Area 7, settings: the audit log can filter import commits and import-token creation/revocation (and the
  "Import token" record type); `GET /api/audit-logs` treats a date-only "to" as the whole day, like the page. Revoking
  an import token asks for confirmation (irreversible and stops the sync that uses it); a failed copy of a new token
  shows an error (the token is shown only once). Sync scheduler "Discard changes" also clears old validation messages.
  Integrations no longer asks for the removed `AI_PROVIDER`.

### Verification (reported by the implementing session, not re-run by the tracker)

- Typecheck and lint clean. Unit 207/207; integration 95/95.
- E2E (Playwright) 19/19, run after the area 1-6 and 8 code; final run after all areas (incl. area 7):
  19/19 (2026-11-21). Production Docker image builds. Area 9 (config, CI, Dockerfile, docs): every setting used,
  no unknown settings configured, CI clean, `npm audit --omit=dev` 0 vulnerabilities.

### Reported, not fixed (low)

- Hourly leads show "Unknown" budget on Leads and in the CSV.
- Restoring a profile version drops unsaved edits.
- A job re-committed while its run is active can be processed twice.
- Very short active hours may never sync.
- The admin username can be locked out by failed logins.
- The Integrations badge can look green after a provider switch.
- Integrations does not show the names of missing variables.
- Foreign-key columns without indexes: `notification_attempts.run_id`, `notifications.recipient_id`,
  `staged_jobs.batch_id`.

### Open decisions for the developer

- Revoke import tokens on password change.
- End env-admin sessions when `ADMIN_PASSWORD` changes.
- Check `X-Forwarded-For` handling live after deploy.
- Verify Neon accepts `sslmode=verify-full` on the first deploy.
- Push, merge and deploy need the developer's OK.
- Check production read-only for WhatsApp rows before `0006`.

### Note

- The Upwork connector is on a different Claude account (the cloud routine's); this development session is
  intentionally not connected to it.

## Upwork search filters follow soft rules (2026-11-28; committed `e1c1425`, merged to `main` as `2f01700` on 2026-11-29)

Gap note: this file was not updated between 2026-11-21 and 2026-11-28. Soft rules themselves came in
`5987d3a` (2026-11-26, "feat(leads): soft rules, Potential score and Hot/Warm/Cold tiers"), and the Company
Leads and Apollo Usage work merged to `main` (`0e50f09`, `aedf8a1`) are not yet recorded here. Needs a
separate update.

Branch discrepancy: the request described this change as being on `feat/company-leads`; `git branch
--show-current` reports `main` (HEAD `aedf8a1`), and the only uncommitted files are the three below.

### Problem

Since 2026-11-26 soft rules (`leads.softRules`, default on) make BUDGET and PAYMENT_VERIFIED only lower the
Potential score. `GET /api/import/context` still sent `fixedMin`/`hourlyMin` and `verifiedPaymentOnly` to the
agent, which passed them to Upwork's `find_jobs` search, so those jobs were dropped at Upwork and never scored.

### Implemented

- `src/modules/imports/service.ts`: new exported `searchFilters(config)`, used by `getImportContext`. With
  soft rules on it returns `fixedMin: null`, `hourlyMin: null`, `verifiedPaymentOnly: false`; job type and
  category are still sent. With soft rules off the previous behaviour is unchanged.
- The sync skill (`SKILL.md`) needed no change: it omits `budget_min` when the value is null.
- `tests/integration/imports.test.ts`: new test "leaves budget and payment verification out of the Upwork
  search when soft rules are on".
- `docs/upwork-sync.md`: new "Search filters" section.

### Verification (as reported by the developer session, 2026-11-28)

- Typecheck: pass.
- ESLint on the changed files: pass.
- Unit tests: 284/284 pass.
- Integration tests: 126/126 pass.
- e2e and production build: not reported as run.

### Open items

- Committed (`e1c1425`) and merged to `main` (`2f01700`) on 2026-11-29.
- Deploy to Render not confirmed in the repository (needs developer confirmation); the live sync keeps filtering at Upwork until it is deployed.
- Expected effect after deploy (not yet observed): more jobs reach screening, Upwork detail calls and OpenAI
  scoring, so connector and OpenAI usage per sync should rise. Check after the first live sync.

## Company Leads: Contacts (2026-11-29; committed `1f896e9`, merged to `main` as `6aa7f46`; deploy not confirmed)

Branch note: the request names `feat/company-contacts`. That branch exists but points at `2f01700` (same as
`main`); the work is uncommitted in the main checkout, and `git branch --show-current` reported `main` at the
time of this update. The Company Leads base module (`5e363e0`/`0e50f09`) and Apollo Usage (`a78e59e`/`aedf8a1`)
are still not given their own sections here.

### Implemented

- Apollo client (`src/modules/apollo/client.ts:96`, `:107`, `src/modules/apollo/people.ts`, `types.ts`): people
  search `POST /mixed_people/api_search` (free, obfuscated names) and reveal `POST /people/bulk_match` (up to 10
  per call, 1 credit per person).
- Per-search contacts criteria (`src/modules/company-search/criteria-schema.ts`): titles, seniorities, similar
  titles, 1-5 people per company; Contacts section in `src/components/companies/search-editor.tsx`.
- Migration `database/migrations/0010_company_contacts.sql`: tables `company_contacts`, `company_run_contacts`,
  `contact_suppressions`; `company_search_runs` gains `contacts_status`, `contacts_found`, `contacts_revealed`,
  `contact_credits`, `contacts_error`, `contacts_updated_at`.
- `src/modules/company-search/contacts.ts`: find and reveal background jobs (one job per run), do-not-contact
  list by email or domain, delete person, 12-month retention (`CONTACT_RETENTION_MONTHS`, `purgeStaleContacts`),
  startup recovery (`recoverContactJobs`); both called at startup from `src/instrumentation-node.ts:40-42`.
- API: `/api/company-search-runs/:id/contacts` (list), `.../contacts/find`, `.../contacts/reveal`,
  `.../contacts/:contactId` (delete); `/api/contact-suppressions` and `/api/contact-suppressions/:id`.
- UI: `src/components/companies/contacts-panel.tsx` on the run page, `/companies/do-not-contact`
  (`suppressions-manager.tsx`).
- Excel export (`src/modules/company-search/export-xlsx.ts`): "Contacts" sheet, verified/likely emails by
  default, `?emails=all` for all, suppressed people excluded, Source and Retrieved On columns.
- Tests: `tests/integration/company-contacts.test.ts` (9 tests), `tests/unit/apollo-people.test.ts`, updated
  `tests/unit/company-export.test.ts`, `tests/e2e/companies.spec.ts`, `tests/live/apollo.test.ts`,
  `tests/fakes/fake-apollo.ts`.
- Docs: `docs/company-leads.md`, `docs/api.md`, `docs/database.md`, `docs/security.md`.

### Verification (reported by the implementing session, 2026-11-29; not re-run by the tracker)

- Lint, typecheck, Prettier check: pass. Build: pass.
- Unit 289 passed; integration 135 passed (9 new contacts tests); e2e companies spec 3 passed.
- Live Apollo test: people search plus 1 reveal passed (verified email returned, `credits_consumed` 1).

### Open items

- Committed and merged on 2026-11-29 (`1f896e9`, `6aa7f46`). Deploy and migration 0010 in production: needs developer confirmation.
- Mobile phone numbers not built.
- Sending email to contacts is out of scope by design.

## Production data: four more search profiles (2026-11-29, no code change, no commit)

Created in production (`https://leads.peepalx.com`) with `POST /api/profiles` from the logged-in admin's browser
session. Each payload was validated locally with `createProfileSchema` (via `npx tsx`) before sending. All four
returned 200 with `active: false` and version 1.

- `4ee76628-c266-4668-bd38-5b47463efdc2` "Full Stack Web Development"
- `e8f5b286-6f1b-4f5e-b1e5-8e8191824f6e` "Integration & Automation"
- `ac91eb59-c5ab-41d0-ad7e-ea5d39bfb8f5` "Data Scraping & Extraction" (disqualifying risk flags: captcha bypass,
  login bypass, personal data harvesting)
- `72547787-acdf-403c-85dd-a3f95a0e9538` "SEO, Digital Marketing & Advertising"

"Zoho – All Products & Development" (now at version 9) is still the only active profile and the only one on the
hourly sync. The four new profiles are meant to be fetched on demand with the Fetch jobs button. The older inactive
profile "TEST – Full stack (low criteria)" was left untouched.

Shared settings (a bit looser than the live Zoho profile; Zoho values in brackets, as stated in the update request):

- AI min score 45 (50); `warmBelowHot` 20; soft rules on; `fitWeight` 60.
- Competition: max proposals "15 to 20" ("10 to 15"), interviewing 5 (3), invites 15 (10).
- Minimum hire rate 40% (50%).
- Budget: job type BOTH with no minimums; `missingBudgetPolicy` NEEDS_REVIEW (FAIL).
- Payment verification required (soft); `maxJobsToEvaluate` 50.
- 12 search keywords each; required skills in ANY mode; e-mail alerts off (no recipient).

Record gap: the Zoho profile was recorded on 2026-11-17 as version 1 with AI min score 75; the edits that took it to
version 9 (and AI min score 50) are not recorded here. Needs developer confirmation if a history is wanted.

### Fetch jobs smoke test (passed 2026-11-29)

- First attempt returned 409 INVALID_STATE "Fetching is not set up for your account": the env-admin login
  (`<username>@env-admin.invalid`) could not be set as `UPWORK_FETCH_OWNER_EMAIL`. Fixed by `dda01b5` (the setting
  also accepts `ADMIN_USERNAME`), merged `b667a94`, live on Render as deploy `dep-dc637f95efls73ac0nd0` (14:17 UTC).
- After that deploy, `GET /api/profiles/4ee76628-.../fetch` returns `canFetch: true`. Fetch request `27937eda`
  (created 14:20 UTC) was fired, picked up by the routine at 14:35 and marked DONE at 14:39.
- Import run `8345cdad` (COMPLETED, 14:39-14:42 UTC): 63 source jobs, 36 passed hard filters, 36 AI-scored,
  21 qualified, 27 rejected, 0 notified (warning NOTIFICATIONS_SKIPPED, alerts off for this profile).
- The fetch request recorded a partial-detail note: details cut short (14 of 80 wanted); page limit hit with older
  in-window jobs unseen for keywords "full stack developer" and "web app development".

### Not verified

- Fetch jobs on the other three new profiles (Integration & Automation, Data Scraping & Extraction, SEO).
- Lead quality and thresholds of the four profiles: the 21 qualified Full Stack leads have not been reviewed.

### Open items (developer)

- Review the Full Stack leads; run Fetch jobs on the other three profiles.
- The detail-call cap (14 of 80) and the page limit may cut results for broad keywords; consider narrowing them.
- The Fetch jobs feature itself (`ff35e0a`, migration 0011 `88ec78e`, merged `b966324`, 2026-11-29) has no section in
  this file yet. Needs a separate update.

## Local testing removal (2026-11-30; committed `a3c99d5`, merged to `main` as `933d999`)

### Implemented

- `a3c99d5` chore: remove local testing setup. Removed all unit, integration, e2e and live tests, the fakes and
  fixtures, Vitest, Playwright, the docker-compose local Postgres, the seed script and test-only provider hooks
  (93 files, about 10.7k lines removed).
- CI now runs format, lint, typecheck, build and the Docker build; no tests.
- From here on, verification is lint, typecheck, format check, build and checks on the live site.

## Leftover local-testing hooks removal (2026-12-01; committed `61b1487`, merged to `main` as `f3ba4f9`, pushed)

### Implemented

- Removed the `isMock` flags from all provider interfaces and implementations.
- Removed the MOCK connection state from the TypeScript unions and the health checks.
- Removed `jobSourceIsMock` and `aiIsMock` from the run snapshot. Old snapshots still parse because zod strips
  unknown keys.
- Removed the "mock" job-link host in `src/lib/security/url.ts`.
- Removed NODE_ENV "test" from the env schema and the logger, and removed `resetEnvCache`.
- Removed the unreachable demo-jobs text on the Integrations page.
- Docs updated: `docs/PENDING.md`, `docs/api.md`, `docs/company-leads.md`, `docs/database.md`, `docs/upwork-sync.md`
  (no more references to deleted test files or `db:seed`).

### Kept on purpose

- The "MOCK" value of the DB enum `integration_state` and its badge label: removing it needs a migration.
- The `provider <> 'mock'` filter on old `ai_calls` rows in `src/modules/ai-usage/service.ts`.

### Verification (actual results)

| Check                  | Result                                           |
| ---------------------- | ------------------------------------------------ |
| `npm run format:check` | ✅ passed                                        |
| `npm run lint`         | ✅ passed                                        |
| `npm run typecheck`    | ✅ passed                                        |
| `npm run build`        | ✅ passed                                        |
| Tests                  | Not run: local testing was removed on 2026-11-30 |
| Render deploy          | ⏳ Not confirmed                                 |

## Job page Rule checks removal and profile action alignment (2026-12-01; merged to `main` as `dda55eb`, pushed)

### Implemented

- `9fcaa30` fix(profiles): profile actions and the Fetch jobs status are right-aligned. `FetchJobsButton` gained an
  `align` prop; the profiles list action column has a fixed width (`lg:w-80`). Files:
  `src/app/(app)/profiles/page.tsx`, `src/app/(app)/profiles/[id]/page.tsx`,
  `src/components/profiles/fetch-jobs-button.tsx`.
- `37f180d` feat(jobs): the "Rule checks" panel is removed from the job detail page
  `src/app/(app)/jobs/[id]/page.tsx`. All Jobs and Qualified Leads both link to `/jobs/[id]`, so the panel is gone
  from both. Hard-check results are still stored and still shown on History run pages (Rejected tab,
  `src/components/history/run-jobs-tabs.tsx`); `docs/troubleshooting.md` now points there.
- Merges: `worktree-docs-fetch-smoke-test` as `a7f8782` (PROGRESS.md conflict resolved by keeping the newer, passing
  smoke-test record) and `fix/profile-actions-align` as `dda55eb`. `main` pushed to origin (`933d999..dda55eb`).

### Verification (actual results)

| Check                  | Result                                                        |
| ---------------------- | ------------------------------------------------------------- |
| `npm run lint`         | ✅ passed                                                     |
| `npm run typecheck`    | ✅ passed                                                     |
| `npm run format:check` | ✅ passed                                                     |
| `npm run build`        | ✅ passed                                                     |
| Tests                  | Not run: local testing was removed on 2026-11-30              |
| Render deploy          | ⏳ Not confirmed (Render workspace not selected, no `gh` CLI) |

### Open items (housekeeping, not acted on)

- Stale stashes: `stash@{0}` "ai-usage-work" (on `feat/sync-windows`) and `stash@{1}` "before-login-merge".
- Remote branch `origin/cloud-routine-sync` (2 commits from 2026-11-14), superseded by the cloud routine work on `main`.
- Uncommitted, outdated PROGRESS.md edit in the worktree `.claude/worktrees/fetch-jobs` (older than `main`'s record).
- Confirm the Render deploy of `dda55eb` and check the job page and profiles list on the live site.

## UI cleanup (2026-12-01; committed `7773b09` on `feat/ui-cleanup`, merged to `main` as `2b23ef7`, pushed)

### Implemented

- New `src/components/ui/password-input.tsx`: password field with a show/hide eye button. Used on the login form
  (`src/app/login/login-form.tsx`) and all three fields of `src/components/settings/change-password-form.tsx`.
- Dashboard (`src/app/(app)/dashboard/page.tsx`): the Recent runs panel is removed; recent qualified leads go full
  width. `src/modules/dashboard/service.ts` fetches only 1 run (for `latestRun`) and no longer returns `recentRuns`.
- Qualified Leads (`src/components/leads/leads-table.tsx`): the Skills matched column is removed (the Excel export
  still includes it); the profile name is an info-tone badge; the Status badge has a hover title with the stored
  decision reason, with a fallback text for Hot/Warm. `src/modules/jobs/queries.ts` now selects
  `l.decision_reasons` as `decisionReasons`.
- Job detail page (`src/app/(app)/jobs/[id]/page.tsx`): the "Runs that checked this job" and "Alerts" panels are
  removed. `getJobDetail` is unchanged because the APIs still use it.
- Profile editor (`src/components/profiles/profile-editor.tsx`): description full width, 5 rows, resizable; fixed
  input widths removed. Budget tab rows: job type and missing-budget policy; then currency, min, max; then hourly
  and currency policy. `src/components/ui/tabs.tsx`: tablist gets `overflow-y-hidden` (removes a stray scrollbar).
- Version history moved into the General tab (`versionHistory` prop on `ProfileEditor`,
  `src/components/profiles/version-history.tsx`). It shows the current version plus the 5 before it
  (`VERSIONS_SHOWN = 6` in `src/app/(app)/profiles/[id]/page.tsx`), each restorable; older versions stay in the
  database and their count is shown. The page header no longer says "Version N".
- Search History list (`src/components/history/runs-table.tsx`): the Problems and Alerts filters and the Duration
  column are removed (the server still accepts the `failedOnly` and `notificationFailures` params). Run page
  (`src/app/(app)/history/[id]/page.tsx`): the Stages and "Settings used by this run" panels are removed.

### Lead tiers (as stated by the developer this session)

- Hot: lead score >= the profile's AI minimum score; an alert is sent.
- Warm: within `warmBelowHot` below that score; kept, no alert.
- Below Warm: Cold, rejected.

### Verification (actual results)

| Check                  | Result                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run format:check` | ✅ passed                                                                                                                                                                                                          |
| `npm run lint`         | ✅ passed                                                                                                                                                                                                          |
| `npm run typecheck`    | ✅ passed                                                                                                                                                                                                          |
| `npm run build`        | ✅ passed                                                                                                                                                                                                          |
| Tests                  | Not run: local testing was removed on 2026-11-30                                                                                                                                                                   |
| Render deploy          | ✅ Live 2026-12-01 15:34 UTC on service `leadpilot` via commit `8ff1fff` (contains `2b23ef7`), deploy `dep-dc7eh95g1s2s73bivfag`. The `2b23ef7` deploy shows "canceled" only because the newer push superseded it. |
| Live site check        | ⏳ Not done yet                                                                                                                                                                                                    |

### Open items

- Check the changed pages on the live site.

## Run page duration removed (2026-12-01; committed `34881d4` on `fix/run-header-duration`, merged to `main` as `ee07ef9`, pushed)

- The run page header (`src/app/(app)/history/[id]/page.tsx`) no longer shows the "took X" duration.
- Render deploy: not confirmed separately.

## Rule-based assessment for jobs the AI did not score (2026-12-01; committed `0cf8ba2` on `feat/rule-assessment`, merged to `main` as `7406bdf`, pushed)

### Problem

Jobs rejected by a rule (`FILTERED_OUT`), set aside as `NEEDS_REVIEW`, or over the per-run AI limit had no AI
qualification and showed only "Not evaluated by AI".

### Implemented

- `src/modules/qualification/rule-groups.ts` (`groupRuleChecks`): groups the stored `run_jobs.hard_check_results`
  into Budget and job type, Client, Competition, Skills and keywords, Job data and source, and Other.
- `src/components/jobs/rule-assessment.tsx`: Lead assessment view with a summary line, the run's decision reasons,
  and one card per group with a passed/total bar and each check's verdict (Pass, Fail, Review, Lowers score,
  Unknown). `NOT_APPLICABLE` checks are hidden.
- `src/app/(app)/jobs/[id]/page.tsx`: shows the rule assessment when the job has no AI qualification.
- `docs/troubleshooting.md`: one line updated.

### Decision

- The developer chose this over sending every job to the AI. It is built only from stored rule results, so it adds
  no AI cost and works for old runs.

### Verification (actual results)

| Check                  | Result                                           |
| ---------------------- | ------------------------------------------------ |
| `npm run format:check` | ✅ passed                                        |
| `npm run lint`         | ✅ passed                                        |
| `npm run typecheck`    | ✅ passed                                        |
| `npm run build`        | ✅ passed                                        |
| Tests                  | Not run: local testing was removed on 2026-11-30 |
| Render deploy          | ⏳ Not confirmed for `7406bdf`                   |
| Live site check        | ⏳ Not done yet                                  |

### Open items

- Confirm the Render deploy of `7406bdf` and check a filtered-out and a needs-review job on the live site.

## Proposal Studio (2026-12-19; merged to `main` as `587fbc4` and deployed 2026-12-20)

Authoritative description: `docs/proposals.md`. Writes Upwork proposals, cold e-mails and short direct messages
from the team's past projects with retrieval-augmented generation: the closest projects are found by vector search
in Postgres and only those are given to the model, which may cite nothing else. Output only: the user copies the
text and sends it manually; nothing is sent automatically.

### Decisions (confirmed with the developer in review, 2026-12-19, as stated in the update request)

- OpenAI only. `OPENAI_DRAFT_MODEL` falls back to `OPENAI_MODEL`; embeddings use `text-embedding-3-small` by default.
- Embeddings stored in Neon via pgvector, not MongoDB.
- Hybrid UI: a form to create the draft plus a refine chat (last 5 messages re-sent, at most 20 changes per draft).
- No bulk import of past projects; about 10 projects today.
- No project delete and no active/hidden flag; no confidential flag.
- Inputs: pasted text or a saved Upwork job. Drafting from companies/contacts is deferred to later.
- Cost control: $10 monthly cap (`AI_DRAFT_MONTHLY_CAP_USD`) plus per-call cost tracking; 30 AI calls per hour per user.
- Drafts are shared by the whole team.
- Starter templates are seeded until the developer supplies their own formats.
- Design choice recorded in `docs/proposals.md`: the plan's separate `draft_sources` table was dropped; citations are
  stored inside each version's JSON.

### Implemented

- Migration `database/migrations/0012_proposal_studio.sql` (+ `meta/0012_snapshot.json`, `_journal.json`):
  `CREATE EXTENSION IF NOT EXISTS vector`; enums `ai_call_purpose`, `draft_kind`, `draft_status`,
  `draft_message_role`; tables `past_projects` (delete blocked by trigger `past_projects_no_delete_trg`),
  `project_embeddings` (`vector(1536)`, `model`, `content_hash`), `proposal_templates` (primary key `kind`, word-range
  check, 3 starter rows seeded), `proposal_drafts` (copied `source_title`/`source_text`, `retrieved` JSON,
  `refinement_count` check), `draft_versions` (unique `(draft_id, version)`), `draft_messages`. `ai_calls` gains
  `purpose` (default `JOB_EVALUATION`; earlier rows with a `company-fit%` prompt version backfilled to
  `COMPANY_CHECK`), `draft_id`, `past_project_id`. No vector index (exact scan); HNSW suggested past ~1,000 projects.
- Schema: `src/lib/database/schema.ts`; domain types `src/types/domain.ts`.
- Module `src/modules/proposals/`: `projects.ts` (project CRUD, embedding on save when the text hash changes,
  "Index now"), `drafts.ts` (create, retry, refine, status; `MAX_REFINEMENTS = 20`, `HISTORY_MESSAGES = 5`, per-user
  rate limit), `prompts.ts` (`proposal-v1`; untrusted text between `<<<SOURCE … SOURCE>>>` markers), `templates.ts`,
  `budget.ts` (monthly cap, `BUDGET_EXCEEDED`), `openai-client.ts` (Responses API, strict JSON, `store: false`).
  Answers citing an id outside the retrieved set are rejected and retried once.
- Provider wiring `src/modules/providers.ts` (`proposalAi`); config `src/lib/configuration/env.ts` and
  `.env.example` (`OPENAI_DRAFT_MODEL`, `OPENAI_DRAFT_TIMEOUT_MS`, `OPENAI_EMBEDDING_MODEL`,
  `AI_DRAFT_MONTHLY_CAP_USD`, `PROPOSAL_TOP_K`); rate rule `proposalAi` (30/hour) in
  `src/lib/security/rate-limit.ts`; embedding prices in `src/modules/ai/pricing.ts`; purpose/draft/project ids in
  `src/modules/ai/usage-ledger.ts`; "By purpose" table in `src/modules/ai-usage/service.ts` and
  `src/app/(app)/ai-usage/page.tsx`; `src/modules/company-search/runner.ts` tags its calls (1 line).
- API: `src/app/api/past-projects/` (`POST`, `PATCH :id`, `POST index`), `src/app/api/proposal-templates/[kind]`
  (`PUT`), `src/app/api/proposal-drafts/` (`POST`, `PATCH :id`, `POST :id/retry`, `POST :id/refine`). OPERATOR+ for
  all writes; VIEWER read-only; costs shown to OPERATOR and ADMIN only.
- Pages: `src/app/(app)/proposals/` (list, `new`, `[id]`), `src/app/(app)/past-projects/` (list, `new`, `[id]`),
  `src/app/(app)/proposal-templates/`; components `src/components/proposals/`; "Proposals" nav group
  (`src/components/layout/nav.ts`); "Draft proposal" button on the job page (`src/app/(app)/jobs/[id]/page.tsx`).
  Small additions in `src/components/ui/badge.tsx`, `field.tsx`, `src/lib/http/errors.ts`, `src/lib/logging/logger.ts`.
- Docs: new `docs/proposals.md`; `README.md`, `docs/api.md`, `docs/architecture.md`, `docs/database.md`,
  `docs/security.md` (one new risk row: prompt injection and invented numbers) updated.

### Verification (reported by the implementing session, 2026-12-19; not re-run by the tracker)

| Check                         | Result                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit`            | ✅ passed                                                                                                               |
| `npm run lint`                | ✅ passed                                                                                                               |
| `npm run build`               | ✅ passed                                                                                                               |
| Prettier                      | ✅ passed                                                                                                               |
| Embedding prices              | ✅ checked on OpenAI's pricing page                                                                                     |
| `npm audit --omit=dev`        | ⚠️ 8 production advisories (6 moderate, 2 high: glob, semver, unzipper chains); same count before and after this change |
| Migration `0012` on Neon      | ✅ Render deploy `dep-dcjmrlom7kps739sa3n0` live 2026-12-20 05:57 UTC; log "Database migrations applied", no errors     |
| Live OpenAI embedding / draft | ⏳ Not verified                                                                                                         |
| `ai_calls` cost rows          | ⏳ Not verified                                                                                                         |
| Tests                         | Not run: local testing was removed on 2026-11-30                                                                        |

### Known limitations (from `docs/proposals.md`)

- Invented numbers inside the prose are forbidden by the prompt but not checked by code; a human must read every draft.
- Prompt injection is reduced (markers, instructions, strict JSON, citation check), not ruled out.
- Calls in progress can exceed the monthly cap by at most their own cost.

### Open items

- ~~Commit, merge and deploy~~: done 2026-12-20. Feature commit `2babc3c`, merge `587fbc4` pushed to `main`; CI passed;
  Render deployed it and applied migration `0012`. `/api/health` 200, `/api/ready` reports the database up,
  `/past-projects` redirects signed-out visitors to login (307). Not yet opened while signed in.
- Add a project and confirm "Indexed" plus a project-embedding row under `/ai-usage` → "By purpose".
- Generate a draft from a saved job, refine once, and check versions, citations and per-draft cost.
- Replace the starter templates once the developer sends their own formats.
- ~~`docs/security.md` audit note out of date~~: a dated 2026-12-19 note with the 8 production advisories was added.
  The advisories themselves are not yet triaged.
- Drafting from companies/contacts: deferred.

## Leftover cleanup (2026-12-01; not done)

All items below were verified as superseded by `main`, but the auto-mode safety check blocked deleting them. The
developer chose to run the deletion commands themselves.

- Stashes `stash@{0}` "ai-usage-work" and `stash@{1}` "before-login-merge" (empty).
- Worktrees `.claude/worktrees/fetch-jobs`, `docs-fetch-smoke-test`, `sync-schedule` (branches merged;
  `fetch-jobs` holds an outdated PROGRESS.md edit).
- Remote branch `origin/cloud-routine-sync` (content already in `main`).

## Environment notes

- Windows 11, Node 22.17.0, Next.js 16.4.0 (16.4.5 on the Phase H branch; 16.4.6 on `ci-cd` from `b3191c0`; Docker/CI use Node 22.23.5), PostgreSQL 16 via Docker (`127.0.0.1:55432`).
- Docker Desktop: Engine 29.7.2, Compose v5.4.0 (Phase E verification). Image builds need several GB free on C:.
- Remote `origin` is configured on GitHub; `main` and `worktree-cloudflare-deploy` are
  pushed. `cloud-routine-sync` is pushed to origin (contains the `ci-cd` commits); the `ci-cd` branch itself is not pushed (2026-11-14).
- Phase G: the Turbopack build passed in the worktree because it had its own `npm ci` `node_modules` (earlier worktrees
  used a junction outside the project root, which Turbopack rejects).
- Development PC: no OpenAI or SMTP credentials locally (production has OpenAI and Brevo on Render). Since 2026-11-21 the app has no mock mode; the test fakes were removed with all tests on 2026-11-30. WhatsApp was removed on 2026-11-14. Phase H reaches Upwork only
  through Claude's Upwork connector (developer's Freelancer account).
- Port 3000 on the developer's machine was in use by the developer's own `next` server (started from the main
  checkout on 2026-10-11 22:11) and was left running. C2 previews used port 3200 with `APP_BASE_URL` overridden to
  match, because the Origin check requires it.
