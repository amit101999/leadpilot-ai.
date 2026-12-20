# LeadPilot AI

LeadPilot finds freelance job postings that fit a saved search profile, filters them with strict business rules, has
an AI model score the ones that pass, and e-mails the best leads. One person or a small team runs it: they
define what a good job looks like once, let the Upwork sync bring in new postings, and get a short list of qualified
leads with the reasons behind each decision.

> **Where jobs come from.** LeadPilot does not search Upwork itself. Jobs come in through the **Upwork sync**: a Claude
> Code agent (a scheduled cloud routine) uses Upwork's official connector and posts the results to LeadPilot's import
> API; LeadPilot then filters, scores and alerts ([docs/upwork-sync.md](docs/upwork-sync.md)).

## What works today

| Area            | Status                                                                                                                                                                                                                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search profiles | ✅ Create, edit (versioned, optimistic locking), duplicate, archive, restore an old version; one active profile per user (the one synced from Upwork); the team's hunting checklist as rules (client hire rate, proposals, interviewing, invites, already hired) and a priority-country score bonus |
| Runs            | ✅ Seven idempotent stages with leases, executed inside the app; cancel; live progress (2 s polling)                                                                                                                                                                                                |
| Hard filters    | ✅ Budget, fixed-price/hourly, payment verification, currency, skills/keywords, keyword coverage %, client conditions, URLs                                                                                                                                                                         |
| AI scoring      | ✅ OpenAI adapter (strict JSON schema), unit-tested with mocked HTTP; used in production                                                                                                                                                                                                            |
| E-mail alerts   | ✅ The only alert channel (leads, run summaries, failure alerts). SMTP (nodemailer) or Brevo HTTPS API; a real test e-mail was accepted by Gmail SMTP; production uses Brevo                                                                                                                        |
| Job source      | ✅ Upwork sync (Claude + Upwork MCP → import API) on a schedule set in Settings (every 1–24 h); import side integration-tested, live Upwork search verified; the cloud routine is paused until the next deploy                                                                                      |
| UI              | ✅ Dashboard, Leads, All Jobs, Profiles, Company Leads, Search History; Admin: Usage (AI and Apollo tabs), Notifications, Integrations, Settings, Audit                                                                                                                                             |
| Company Leads   | ✅ Apollo.io company discovery: saved searches with your own keywords and filters, credit-capped runs (pause/resume/stop), whole-word relevance check, Excel export ([docs/company-leads.md](docs/company-leads.md)). Live search and enrichment verified 2026-11-28. ⚠️ Needs `APOLLO_API_KEY`     |
| AI usage & cost | ✅ Every AI call recorded (tokens, latency, status, estimated cost) and shown on `/ai-usage`. ⚠️ Cost is an estimate from a price table (`gpt-4o-mini` priced from OpenAI's model page). Not yet checked against a live run                                                                         |
| Proposal Studio | 🟡 Past projects (embedded with OpenAI, stored in Neon with pgvector) → Upwork proposals, cold e-mails and direct messages in your template, with a refine chat and per-draft cost ([docs/proposals.md](docs/proposals.md)). Built 2026-12-19; not yet verified live                                |
| Auth            | ✅ Email + password (argon2), server-side sessions, roles VIEWER < OPERATOR < ADMIN                                                                                                                                                                                                                 |
| Deployment      | ✅ Render (Docker image from the `Dockerfile`) + Neon Postgres + Brevo, at `https://leads.peepalx.com`                                                                                                                                                                                              |

## Development

There is no local test setup (no local database, seed or automated tests; removed 2026-11-30). Changes are
checked with format, lint, type check and a production build, locally and in CI, and then verified on the live site.

```sh
npm ci
npm run typecheck && npm run lint && npm run build
```

`npm run dev` still works if `.env` points `DATABASE_URL` at a reachable Postgres (for example a Neon branch).

The app has no demo mode: runs only process jobs delivered through the import API, AI scoring needs
`OPENAI_API_KEY`, and alerts need SMTP or Brevo settings. Until a service is configured, its Integrations card says
"not configured" and nothing is faked. To try it locally, create an import token on the Profiles page and run the
Upwork sync against `http://localhost:3000` ([docs/upwork-sync.md](docs/upwork-sync.md)); add OpenAI and e-mail
settings to `.env` to see scoring and alerts.

Production runs free on Render + Neon at `https://leads.peepalx.com` ([docs/deployment.md](docs/deployment.md)).
CI (GitHub Actions) checks every push (format, lint, types, build, Docker image); Render deploys `main` once those checks pass.

## Commands

| Command                                       | Purpose                                   |
| --------------------------------------------- | ----------------------------------------- |
| `npm run dev` / `npm run build` / `npm start` | Develop, build, run the production server |
| `npm run lint` / `npm run typecheck`          | ESLint, `tsc --noEmit`                    |
| `npm run format` / `npm run format:check`     | Prettier                                  |
| `npm run db:generate` / `db:migrate`          | Drizzle migrations                        |

## Stack

Next.js 16 (App Router, React 19, TypeScript strict) for both UI and API · PostgreSQL 16 with Drizzle ORM · zod
validation · Tailwind CSS · pino logging · argon2 password hashing · OpenAI SDK · Docker (production
image).

## Documentation

| Document                                               | Contents                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md)           | Components, run lifecycle, design decisions and trade-offs |
| [docs/database.md](docs/database.md)                   | Tables, constraints, migrations, integrity guarantees      |
| [docs/api.md](docs/api.md)                             | Every endpoint, auth rules, errors, rate limits            |
| [docs/security.md](docs/security.md)                   | Threat model, controls in place, known risks               |
| [docs/proposals.md](docs/proposals.md)                 | Proposal Studio: RAG drafts from past projects             |
| [docs/upwork-access.md](docs/upwork-access.md)         | Future option: a direct Upwork API job source              |
| [docs/upwork-sync.md](docs/upwork-sync.md)             | Importing real Upwork jobs through Claude + Upwork MCP     |
| [docs/deployment.md](docs/deployment.md)               | Render + Neon production, CI, backups                      |
| [docs/troubleshooting.md](docs/troubleshooting.md)     | Common problems and fixes                                  |
| [docs/progress/PROGRESS.md](docs/progress/PROGRESS.md) | What was built in each phase, decisions and verification   |
