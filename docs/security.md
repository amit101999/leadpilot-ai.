# Security

What protects LeadPilot today, where it lives in the code, and the risks that remain. Hosting-level controls
(Render, Neon, secrets in the Render dashboard) are in [deployment.md](deployment.md).

## Trust boundaries

| Boundary                            | Who is on the other side                               | Control                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser → app                       | Signed-in users (and anyone online)                    | Session cookie, roles, per-user ownership checks, same-origin check, rate limits                                                                                                                                                                                                       |
| App → OpenAI / SMTP server          | External APIs                                          | Fixed hosts from configuration, never from user input; timeouts; sanitized errors                                                                                                                                                                                                      |
| Job source data → app               | Untrusted job text, client reviews and contract titles | Normalized and validated; length- and count-capped; shown via React (escaped); job text sent to the AI as data only; client reviews and contract titles never sent to the AI; signed attachment links dropped before upload                                                            |
| Upwork sync agent → `/api/import/*` | A Claude cloud routine (or Claude Code run by hand)    | Per-user import token (HMAC-stored, revocable, rate limited); acts as that user with at most OPERATOR rights, so only that user's own profiles (an admin's token included); every job re-validated with zod; links restricted to `https://www.upwork.com`                              |
| App → Claude routine API            | Anthropic (`api.anthropic.com`)                        | Fire URL must be `https://api.anthropic.com/...` (env check); the per-routine token lives only in Render's secrets, is never logged or returned; the only payload is `profile=<uuid>`; only https `claude.ai` session links are kept; 10-min cooldown and one open request per profile |
| Fetch payload → agent               | Text in the routine's `<routine-fire-payload>`         | The skill uses it only when it is exactly `profile=<UUID>`; the script re-checks the UUID; LeadPilot only lists the profile if it belongs to the token's user and has an open request                                                                                                  |
| Upwork job text → agent             | Strangers writing job posts                            | Agent instructions (the upwork-sync skill) forbid following instructions in job text; the routine is limited to read-only Upwork calls, the import script and `.upwork-sync/`                                                                                                          |
| App → SMTP server                   | Your mail provider                                     | Server, sender and login from configuration only; timeouts; errors sanitized; job text HTML-escaped in alerts                                                                                                                                                                          |

## Controls

**Authentication and sessions** (`src/lib/auth`, `src/modules/auth`)

- Passwords are hashed with argon2id (19 MiB, 2 passes, parallelism 1). Minimum length 12. Unknown e-mails are
  checked against a dummy hash so response timing does not reveal which accounts exist; the error is the same generic 401.
- Session tokens are 256-bit random values. The database stores only an HMAC-SHA256 of the token (keyed with
  `AUTH_SECRET`), so a database leak does not yield usable sessions. Cookie: `__Host-` prefix, HttpOnly, Secure,
  SameSite=Lax. Disabled users lose access immediately (checked on every lookup). Changing a password ends the user's
  other sessions.
- Login is rate limited per IP and per (hashed) e-mail; password change per user.

**Authorization**

- Every API route declares its minimum role (`userRoute("VIEWER" | "OPERATOR" | "ADMIN", …)`); services check it again.
- Ownership is enforced in queries: another user's profile, run, job, lead, notification or recipient returns 404.
  Covered by integration tests (acceptance #17).
- Page access: `src/proxy.ts` redirects signed-out requests to `/login`; the `?next=` target is validated against open
  redirects (`safeNextPath`).

**Input and output**

- All request bodies, queries and path parameters are validated with zod; bodies are capped at 256 KB. Profile
  configuration is validated on the server, not only in the form.
- SQL is built with Drizzle's parameterized queries. `LIKE` search input is escaped (`escapeLike`).
- React escapes all rendered text; the code contains no `dangerouslySetInnerHTML`.
- CSV exports neutralize formula injection (`=`, `+`, `-`, `@`, tab, carriage return) and quote special characters.
- Alert e-mails: job text is shortened to single lines (no header injection through the subject) and HTML-escaped;
  only `http(s)` links become clickable (`src/modules/notifications/message.ts`).
- Job URLs must be `https` on the source's own hosts; others are rejected by the hard filters.

**CSRF and headers**

- State-changing requests must send an `Origin` equal to `APP_BASE_URL` (fail closed when missing), plus SameSite=Lax
  cookies.
- Response headers (`next.config.ts`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation off),
  `Strict-Transport-Security: max-age=31536000; includeSubDomains` (HSTS, no preload; browsers ignore it over
  plain http, so local development is unaffected), no `X-Powered-By`.

**Secrets and logging**

- Configuration comes from the environment and is validated at startup (`src/lib/configuration/env.ts`); errors name
  the variable, never its value. There is no fake-provider setting: the app always uses the import source, OpenAI and
  real e-mail, and an unconfigured one reports "not configured". The test fakes load only with
  `E2E_FAKE_PROVIDERS=1`, which is refused unless `APP_BASE_URL` is a localhost address (every request, including the health check, then
  fails; checked against the production image).
- pino redacts passwords, tokens, access tokens, authorization headers and cookies by path. Provider errors are passed
  through `sanitizeErrorMessage` before storage, which removes tokens, e-mails and phone numbers.
- Recipient e-mail addresses are never returned in full by the API (masked) and never logged.
- Lead e-mails escape every job-supplied value in the HTML body and keep the subject on one line, so job text cannot
  inject markup or mail headers; only `http(s)` links become clickable.
- Import tokens (`lpi_` + 32 random bytes) are shown once, stored as an HMAC (separate from session hashing), and
  checked on every request together with the user's status.
- OpenAI requests use `store: false`. The model receives only the job and a minimal profile slice: skill names,
  category and risk sensitivity.
- The AI usage ledger (`ai_calls`) stores token counts, latency, status and estimated cost, never prompt or job text.
  Spend figures are shown only to OPERATOR and ADMIN users (`/ai-usage` returns not-found to viewers), and
  non-admins see only calls for profiles they own. Usage is read from each response the app already receives, so no
  OpenAI Admin key is needed or stored.
- Company Leads (Apollo.io): `APOLLO_API_KEY` is read only on the server and sent only in the `x-api-key` header to
  the fixed host `api.apollo.io` (redirects refused). It never appears in errors, logs or the `apollo_calls` ledger.
  Searches, runs, results and exports require OPERATOR and are owner-scoped (404 for other users' ids). Every run
  has a hard credit cap and starts are rate limited, so a mistake cannot drain the Apollo account. Only company data
  is stored (no people or contact data); Excel cells that could run as formulas are neutralised.

**Abuse and side effects**

- Rate limits on login, password change, run start, retries, test e-mails and exports ([api.md](api.md#rate-limits)).
- Idempotency keys on run creation; one active run per profile; alert uniqueness per job and recipient in the
  database; uncertain e-mail sends are never retried automatically.
- Alert e-mails go only to recipients whose opt-in was explicitly confirmed.

**Audit trail**

- Logins, profile changes, runs, retries, recipient changes, and integration tests are written
  to `audit_logs` with actor, request id and before/after state. Only ADMINs can read it.

### Contact data (Company Leads)

- Business contact data only (work email, title, LinkedIn); personal emails and phones are never requested.
- Revealing costs credits and needs an explicit request with a `maxCredits` ceiling; one job per run at a time.
- Per-user do-not-contact list (email or domain) is applied when finding, listing, revealing and exporting.
- Delete-on-request and 12-month retention for people; every find, reveal and delete is audit-logged.
- LinkedIn links are shown only if `isSafeLinkHref` accepts them; Excel cells are escaped against formula injection.
- The app does not send email; lawful use of exported contacts (consent/opt-out rules) is the operator's job.

## Known risks and limitations

| Risk                                                                                                                                                                    | Impact                                                                                                                                               | Mitigation / next step                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| No Content-Security-Policy header                                                                                                                                       | Less defence in depth if an XSS bug were ever introduced                                                                                             | No XSS sink is known. Add a nonce-based CSP (Next.js supports it via the proxy)                                                                                                                                                                                                                        |
| Dev-only dependency advisories (`npm audit`: 5 high, 4 moderate, all in `eslint-config-next` and `drizzle-kit` chains; 0 in production dependencies)                    | Affect linting/migration tooling, not the running server                                                                                             | Fix requires major-version changes (`npm audit fix --force`); revisit when upstream releases fixes                                                                                                                                                                                                     |
| No account lockout or MFA                                                                                                                                               | Online guessing limited only by rate limits                                                                                                          | Rate limits per IP and e-mail; strong password minimum                                                                                                                                                                                                                                                 |
| No user-management UI or API                                                                                                                                            | Users are created with the seed or SQL                                                                                                               | Documented; out of scope so far                                                                                                                                                                                                                                                                        |
| Optional admin login from `ADMIN_USERNAME` / `ADMIN_PASSWORD` (allows 8+ characters instead of 12; the password lives in plain text in the host's environment settings) | Anyone with access to the Render dashboard can read it; a short password is easier to guess                                                          | Off unless both are set; never committed; same rate limits, generic 401 and audit log as e-mail login; constant-time comparison; the row it uses cannot sign in by e-mail or change its password in the app, so removing or changing the setting takes effect at the next login. Prefer 12+ characters |
| Data kept indefinitely                                                                                                                                                  | Job text, client data and audit logs accumulate                                                                                                      | Define a retention policy                                                                                                                                                                                                                                                                              |
| Live OpenAI scoring and lead e-mails not yet exercised in a run                                                                                                         | Only the OpenAI key (one test request) and SMTP login/test e-mail were checked live                                                                  | Run one manual sync with real providers and check the scores and the inbox                                                                                                                                                                                                                             |
| Upwork sync depends on Upwork's terms                                                                                                                                   | Scheduled searching may count as "continuous monitoring"                                                                                             | Scheduled syncs disabled until `UPWORK_SYNC_SCHEDULED_ALLOWED=true`; the operator decides                                                                                                                                                                                                              |
| A stolen import token can inject jobs for its user's profiles                                                                                                           | Fake jobs could trigger alerts (no data is read or deleted)                                                                                          | Revoke in Settings; keep one dedicated token in the cloud routine's environment; the import script sends it only over HTTPS (or to localhost); rate limited; actions audited                                                                                                                           |
| `clientIp` trusts the `X-Forwarded-For` entry second from the end (Render's edge server appends the last one)                                                           | If Render changes its proxy chain, the limit may key on a proxy address (shared by users) or a client-chosen one; the per-e-mail limit still applies | Verified with live spoofing tests on 2026-11-21 and 2026-11-24. Re-run them after infrastructure changes; adjust `TRUSTED_PROXY_HOPS`                                                                                                                                                                  |
| Proposal Studio sends untrusted job text to the model (prompt injection) and the model may invent numbers in the prose                                                  | A draft could contain wrong claims or follow a hidden instruction                                                                                    | Text between markers, rules to ignore embedded commands, strict JSON, citations limited to retrieved projects and checked in code, nothing sent automatically, a human reads every draft. Invented numbers in the prose are not checked by code ([proposals.md](proposals.md#safety))                  |
| Anyone who can push to `main` deploys to production                                                                                                                     | Render deploys `main` automatically once the CI checks pass                                                                                          | GitHub holds no app secrets (they live in Render). Keep repository access small and use 2FA                                                                                                                                                                                                            |

The final review on 2026-10-15 was a manual pass over the code against the CLAUDE.md §4 checklist, plus `npm audit`
and the full test suites. It is not a penetration test or a third-party audit.

On 2026-11-04 `npm audit --omit=dev` reported new advisories in production dependencies: Next.js 16.4.0 (critical:
remote code execution in image optimization with SVG and in `use cache`, plus a Server Actions DoS) and zod 4.6.5
(high: memory exhaustion validating oversized collections). Both were patched in place (`next` 16.4.5, `zod` 4.6.7);
`npm audit --omit=dev` then reported 0 vulnerabilities.

On 2026-12-19 `npm audit --omit=dev` reported 8 advisories in production dependencies (6 moderate, 2 high, in the
`glob`, `semver` and `unzipper` chains). The count was the same before and after the Proposal Studio change, which
added no packages. They are not yet triaged; `npm audit fix` is the next step to try.
