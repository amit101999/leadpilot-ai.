# Proposal Studio

Writes Upwork proposals, cold e-mails and short direct messages from the team's past projects. It is retrieval-
augmented generation (RAG): the projects closest in meaning to the job are found with vector search in Postgres,
and only those are given to the model, which may cite nothing else. LeadPilot only writes the text. You copy it
and send it yourself; nothing is sent automatically.

Status: implemented on branch `feat/proposal-studio` (2026-12-19). Lint, type check and production build pass.
**Not yet verified live**: migration `0012` on Neon (pgvector), a real OpenAI embedding and draft, and the cost
rows. See [Verification](#verification).

## How it works

```
Past Projects page ──save──► past_projects ──embed (if text changed)──► project_embeddings (vector 1536)
                                                    │ OpenAI text-embedding-3-small
New draft (saved job / pasted JD / business info) ─► proposal_drafts ─┐
                                                                     ▼
   1. embed any project that is missing or out of date
   2. embed the job text ──► cosine search (pgvector <=>) ──► top K projects (PROPOSAL_TOP_K, default 3)
   3. prompt = rules + template + those K projects + job text (between <<<SOURCE … SOURCE>>> markers)
   4. OpenAI Responses API, strict JSON ──► validate (shape + every cited id must be one of the K) ──► version 1
Chat message ─► current version + last 5 messages + same projects (+ any project named by title) ─► next version
Every OpenAI call ─► ai_calls row (purpose, tokens, cost, draft_id / past_project_id)
```

Code: `src/modules/proposals/` (`projects.ts`, `drafts.ts`, `prompts.ts`, `templates.ts`, `budget.ts`,
`openai-client.ts`). Pages: `/proposals`, `/proposals/new`, `/proposals/[id]`, `/past-projects`,
`/past-projects/new`, `/past-projects/[id]`, `/proposal-templates`. A "Draft proposal" button on each job page
opens `/proposals/new?jobId=…`.

## Features

- **Past projects**: add and edit (title, industry, one free-text project description, tech stack, links). Until 2026-12-20 a project had separate problem, solution, outcomes, duration and tag fields; migration `0013` merged them into the description and `0014` dropped them.
  There is no delete, enforced by a database trigger, because drafts cite projects. Each save embeds the
  project. If embedding fails the save still stands, the project shows "Not indexed", and it is retried before
  the next draft or with "Index now".
- **Templates**: one per kind (Upwork proposal 150-250 words, cold e-mail 80-120 words with a subject line,
  direct message 25-60 words), seeded by the migration as starters. Edit the structure, word range, an example
  in your format on `/proposal-templates`. There is no separate signature field (removed 2026-12-20); write a sign-off into the instructions or the example if you want one.
- **Drafts**: started from one of three sources (`source_type`):
  - a **saved job** in LeadPilot, picked with a title search; the draft is then tagged on that job;
  - a **pasted job description**;
  - **pasted business info** (what the company does, website text, notes), for cold e-mails and DMs. The model is
    told there is no job post and to pitch where the team's experience fits, without inventing needs.

  Any output type works with any source. The type defaults to Upwork proposal for jobs and cold e-mail for
  business info. The source text is copied into the draft, so later job updates never change it. It is not shown on
  the draft page (removed 2026-12-20), but the model still uses it for every chat change. A draft has a body, a subject line (e-mail only), 2-3 questions for the client, and the cited
  projects with a reason for each. Copy buttons are on the page.

- **Chat**: each message produces a new version, and older versions stay viewable. At most 20 changes per draft
  (`MAX_REFINEMENTS`). Naming a past project by its title in a message makes it citable.
- **Status**, set by hand: Draft, Sent, Responded, No response, Converted, Rejected. The Drafts list filters by
  status and tags each draft with its source.
- **Job tagging**: a job's page lists the drafts written from it ("Proposals" panel), and All Jobs shows a
  "Drafted" badge.
- **Cost**: per draft on its page, this month's spend against the cap on `/proposals`, and a "By purpose" table
  on `/ai-usage`.

## Settings

| Variable                   | Default                  | Purpose                                                                    |
| -------------------------- | ------------------------ | -------------------------------------------------------------------------- |
| `OPENAI_API_KEY`           | (none)                   | Shared with job scoring                                                    |
| `OPENAI_DRAFT_MODEL`       | `OPENAI_MODEL`           | Model that writes drafts; set it to use a stronger model than job scoring  |
| `OPENAI_DRAFT_TIMEOUT_MS`  | `60000`                  | Per-request timeout for drafts and embeddings                              |
| `OPENAI_EMBEDDING_MODEL`   | `text-embedding-3-small` | `text-embedding-3-small` or `-large` (both asked for 1536 dimensions)      |
| `AI_DRAFT_MONTHLY_CAP_USD` | `10`                     | Calls stop once this UTC calendar month's Proposal Studio spend reaches it |
| `PROPOSAL_TOP_K`           | `3`                      | Projects retrieved per draft (1-10)                                        |

Changing the embedding model makes every project "Needs re-index"; the next draft (or "Index now") re-embeds them.

## Access

Drafts, projects and templates are shared by the whole team (one user today). VIEWER can read everything but
not spend money or edit. OPERATOR and ADMIN can add and edit projects and templates, generate, chat and set
status. Costs are shown to OPERATOR and ADMIN only, as on the AI Usage page.

## API

All routes need a session cookie and the same-origin check. Bodies are validated with zod. Pages read data on the
server, so the only GET endpoint is the job search used by the New draft form.

| Method  | Path                                       | Role      | Body / result                                                                                                                                               |
| ------- | ------------------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST`  | `/api/past-projects`                       | OPERATOR+ | Project fields → `{ project, indexError }` (201)                                                                                                            |
| `PATCH` | `/api/past-projects/:id`                   | OPERATOR+ | Project fields (full replace) → `{ project, indexError }`                                                                                                   |
| `POST`  | `/api/past-projects/index`                 | OPERATOR+ | → `{ embedded, error }`                                                                                                                                     |
| `PUT`   | `/api/proposal-templates/:kind`            | OPERATOR+ | `{ name, instructions, example?, minWords, maxWords }`                                                                                                      |
| `POST`  | `/api/proposal-drafts`                     | OPERATOR+ | `{ sourceType: "JOB", kind, jobId }` or `{ sourceType: "JOB_DESCRIPTION" \| "BUSINESS_INFO", kind, sourceTitle?, sourceText }` → `{ draftId, error }` (201) |
| `GET`   | `/api/proposal-drafts/job-options?search=` | OPERATOR+ | The 10 newest visible jobs, or those matching the title or Upwork id                                                                                        |
| `POST`  | `/api/proposal-drafts/:id/retry`           | OPERATOR+ | Writes version 1 again for a draft whose generation failed                                                                                                  |
| `POST`  | `/api/proposal-drafts/:id/refine`          | OPERATOR+ | `{ message }` → `{ version, refinementsLeft }`                                                                                                              |
| `PATCH` | `/api/proposal-drafts/:id`                 | OPERATOR+ | `{ status: DRAFT \| SENT \| RESPONDED \| NO_RESPONSE \| CONVERTED \| REJECTED }`                                                                            |

`POST /api/proposal-drafts` creates the draft first and returns its id even when writing failed. In that case
`error` says why and the draft page offers "Try again", without pasting the text again. Errors: `BUDGET_EXCEEDED` (409),
`AI_UNAVAILABLE` (503: not configured, refused, timed out, or two unusable answers), `INVALID_STATE` (409: no past
projects, change limit reached), `RATE_LIMITED` (429: 30 Generate/Try again/chat calls per user per hour).

## Data

Migration `0012_proposal_studio.sql` enables `vector`, then adds:

- `past_projects`: delete is blocked by the trigger `past_projects_no_delete_trg`.
- `project_embeddings`: one row per project with `model`, `content_hash` (sha256 of model + embedded text) and
  `vector(1536)`.
- `proposal_templates`: primary key `kind`, seeded with 3 rows, word-range check.
- `proposal_drafts`: `kind`, `source_type`, `status`, `job_id` (set null), copied `source_title`/`source_text`, `retrieved`
  (JSON: project id, title, similarity), `refinement_count` (≥ 0).
- `draft_versions`: immutable versions, unique `(draft_id, version)`; `content` JSON holds subject, body,
  questions and citations (with the project title at the time).
- `draft_messages`: the chat; an assistant message links to the version it produced.
- `ai_calls`: gains `purpose` (enum, default `JOB_EVALUATION`; earlier company-check rows are backfilled to
  `COMPANY_CHECK`), `draft_id` and `past_project_id`. Existing rows are otherwise unchanged.

The plan listed a separate `draft_sources` table. Citations are stored inside each version's JSON instead, which
keeps the snapshot with the version and saves a join.

Search is exact (no vector index): a sequential scan over a few hundred 1536-dimension vectors takes milliseconds.
Add an HNSW index (`USING hnsw (embedding vector_cosine_ops)`) once the library passes roughly 1,000 projects.

## Safety

- **Invented facts**: the model gets only the retrieved projects, and the answer is rejected and retried once if
  it cites any other id. Invented numbers _inside_ the text are forbidden by the instructions but **not checked
  by code**. Read each draft before sending it.
- **Prompt injection**: job posts are untrusted. They sit between `<<<SOURCE … SOURCE>>>` markers (marker
  characters inside the text are broken up), the instructions say to ignore commands in them, and the output is
  a strict JSON schema. This reduces the risk but cannot rule it out, which is another reason nothing is sent
  automatically. Screening requests such as "start with the word X" are followed on purpose.
- **Cost control**: the monthly cap is checked before every call. Calls already in progress can go over it by at
  most their own cost. There is also the hourly rate limit and the change limit per draft, and only the last 5
  messages are re-sent.
- OpenAI requests use `store: false`. Nothing is logged except ids, counts and cleaned error messages.
- Drafts are shown as plain text (no HTML rendering). Project links are stored but not rendered as links.

## Verification

Done on 2026-12-19: `npx tsc --noEmit`, `npm run lint`, `npm run build` (all passed). Embedding prices were checked
on developers.openai.com/api/docs/pricing.

Not done yet (needs the deployed app, because there is no local database by design):

1. Deploy, then confirm migration `0012` applied (the logs say "Database migrations applied" and
   `/past-projects` loads).
2. Add a project and check that it shows "Indexed" and that `/ai-usage` → "By purpose" shows a project-embedding row.
3. Generate a proposal from a saved job, ask for one change in the chat, and check the versions, the citations and
   the per-draft cost.

## Data reset (2026-12-20)

Migration `0015` deleted every past project, embedding and draft (with versions and chat), at the owner's request,
so the status and source changes needed no data conversion. Templates and the `ai_calls` cost history were kept;
their links to the deleted rows were cleared first. The no-delete guard on `past_projects` was lifted only for that
statement and restored straight after.
