# Company Leads (Apollo.io)

Find companies on Apollo.io with your own categories, keywords and filters, check each one against your relevance
rules, and export the real results to Excel. Nothing is hardcoded: a "Zoho consulting partners in India" search
and an "ERP implementation firms in Germany" search are both just saved data.

**Where:** sidebar → **Company Leads** (OPERATOR and ADMIN). **Setup:** set `APOLLO_API_KEY` (server only), then
**Integrations → Company discovery → Test connection** (free).

## Using it

1. **New search**: give it a name/category and the filters:
   - _Apollo filters_ narrow Apollo's own search (cheap): keyword tags, excluded tags, HQ locations (country, US
     state, city, ZIP), excluded locations, industries (exact Apollo names), technologies (Apollo ids such as
     `zoho_crm`), company size, revenue range, name contains. At least one of keyword tags, name, industry,
     technology or industry code is required, so a search can never page through Apollo's whole database.
   - _Relevance check_ is applied to each company's Apollo description, keywords and technologies, with whole-word
     matching: **must mention** (at least _K_ different terms) and **irrelevant if it mentions**. An IT company is
     never assumed to be a Zoho consultancy because of its industry.
2. **Run**: choose how many relevant companies to collect (1-1,000) and a **credit cap**. The page shows the most
   the run can cost before anything is spent.
3. **Watch progress**: relevant / not relevant / duplicates / credits used update live. **Pause**, **Resume** and
   **Stop** take effect between batches.
4. **Download Excel** when the run ends (also after Stop).

Editing a search changes future runs only; every run keeps the criteria it started with.

## Getting results (and why a search can return 0)

Apollo combines filter groups with AND: a company must match one keyword tag **and** one location **and** one
industry **and** one size range, so a single group that matches nothing gives 0 companies. Three tools help:

- **Industry suggestions**: the Industries field offers Apollo's industry names while typing
  (`src/modules/company-search/apollo-industries.ts`) and flags names Apollo does not know ("paint
  manufacturing" matches nothing; paint makers are "chemicals"). The warning does not block saving.
- **Test filters (1 credit)**: in the editor, runs one Apollo search with the current, unsaved filters and shows
  how many companies Apollo has, with a few names (`POST /api/company-searches/preview`).
- **Zero-result explanation**: when a run ends because Apollo found 0 companies, the run page says so and lists
  the likely causes worked out from the criteria (`src/modules/company-search/diagnostics.ts`).

Keyword tags describe the company itself: `zoho` finds Zoho partners and consultants. To find possible customers
in another industry, search by that industry and leave out your own service keywords.

## Credits and limits

| Apollo call        | Endpoint                                               | Cost                          |
| ------------------ | ------------------------------------------------------ | ----------------------------- |
| Company search     | `POST /api/v1/mixed_companies/search` (100 per page)   | 1 credit per page             |
| Company enrichment | `POST /api/v1/organizations/bulk_enrich` (10 per call) | 1 credit per company returned |
| Connection test    | `GET /api/v1/auth/health`                              | free                          |

A run never spends more than its cap and never collects more than requested:

- a search page is bought only while relevant companies are still needed and a credit is left;
- companies of a bought page are saved with the cursor (`pending_company_ids`), so a crash or pause never buys
  the same page twice;
- enrichment batches are no larger than the relevant companies still needed, never beyond the cap;
- a company enriched in the last **90 days** (by any search) is reused for free;
- later runs of the same search pass the companies already found as `not_organization_websites_list[]`, so Apollo
  does not return (or charge for) them again;
- the run stops as soon as it holds the requested number of relevant companies.

Rate limits are read from Apollo's `x-*-requests-left` headers and stored per call. A 429 waits Apollo's
`retry-after` (up to 65 s, at most 3 attempts per call); a longer wait (hourly or daily limit), a timeout or a
server error **pauses** the run with a message (Resume continues it). A rejected key or request **fails** it.

## How a run works

```
POST /api/company-searches/:id/runs (Idempotency-Key)   ── frozen criteria + limits, one active run per search
  └─ after() → runCompanySearch (src/modules/company-search/runner.ts), lease-protected
       loop: renew lease → honour stop/pause → target reached? → pending companies? → judge a batch
             → else cursor exhausted? → credit left? → buy next search page
       judge a batch: enrich (≤10, ≤ still needed, ≤ credits left, skip if cached) → relevance → results rows
  end: COMPLETED (TARGET_REACHED | EXHAUSTED | CREDIT_CAP), STOPPED, PAUSED (transient Apollo error), FAILED
```

Start-up recovery (`src/instrumentation.ts` → `recoverCompanySearchRuns`) re-dispatches queued or running runs whose
lease expired, so a deploy, restart or Render's free-plan sleep never strands a run.

## Data

`company_searches` (saved criteria), `company_search_runs` (frozen criteria, limits, cursor, counters, credits),
`companies` (one row per Apollo organization, shared; normalized fields plus raw search and enrichment JSON),
`company_search_results` (per run: RELEVANT/IRRELEVANT, matched keywords, reasons), `company_exports` (each Excel
download with its criteria) and `apollo_calls` (every Apollo call: endpoint, status, credits, rate headroom; never
the key). Migration `0009_company_search` (additive). Details: [database.md](database.md).

## Excel export

`GET /api/company-search-runs/:id/export.xlsx` (`?irrelevant=1` adds the rejects with reasons).

- **Companies** sheet: one row per relevant company (de-duplicated by domain), bold frozen header, auto-filter.
  Columns: Company Name, Website, Industry, Description, Employee Count, Company Size, Revenue (USD), Founded,
  Country, State, City, LinkedIn URL, Technologies, Keywords, Matched Keywords, Search Category, Apollo Company ID.
  Missing values are empty cells.
- **Search** sheet: the frozen criteria, status, counts and credits used.
- Cell text that a spreadsheet could run as a formula (`= + - @`, after leading spaces, and full-width `＝＋－＠`)
  is prefixed with `'`.

## API

| Method     | Path                                                     | Notes                                                                           |
| ---------- | -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| GET / POST | `/api/company-searches`                                  | List / create (body validated by `searchInputSchema`)                           |
| GET / PUT  | `/api/company-searches/:id`                              | Read / replace settings                                                         |
| POST       | `/api/company-searches/:id/archive`, `/restore`          | Archive refuses while a run is active                                           |
| GET / POST | `/api/company-searches/:id/runs`                         | Run history / start (`Idempotency-Key` header; body `maxResults`, `maxCredits`) |
| POST       | `/api/company-searches/preview`                          | Test filters: Apollo match count for `{ criteria }` (1 credit, rate limited)    |
| GET        | `/api/company-search-runs/:id`                           | Progress                                                                        |
| POST       | `/api/company-search-runs/:id/pause`, `/resume`, `/stop` | Run control                                                                     |
| GET        | `/api/company-search-runs/:id/results`                   | `?status=RELEVANT\|IRRELEVANT\|ALL&page=&pageSize=`                             |
| GET        | `/api/company-search-runs/:id/export.xlsx`               | Excel download (rate limited)                                                   |

All require OPERATOR or ADMIN; searches and runs are owner-scoped (other users' ids return 404).

## Optional AI check

Off by default; switched on per search in the editor ("Also check each match with AI") with a plain-language
description of the ideal company. It runs **only for companies that already passed the keyword check**, so it
never pays for obvious misses.

- Model and key: the same `OPENAI_API_KEY` / `OPENAI_MODEL` as job scoring (`src/modules/company-search/ai-check.ts`,
  prompt `company-fit-v1`, strict JSON `{ fit, score, reason }`, `store: false`). The company profile is sent as
  untrusted data with an instruction to ignore anything written inside it.
- A company the AI judges a poor fit becomes **not relevant** with the reason "AI check: ..."; a fit keeps its
  score (0-100) and reason, shown in the results table and in an "AI Verdict" Excel column.
- If the AI check fails (OpenAI down, not configured, malformed answer after one retry), the keyword verdict is
  kept and the result says "AI check failed: ...". It never hides a company or stops the run.
- Every AI call is written to `ai_calls`, so its cost is on the AI Usage page. These rows have no search profile,
  so the AI Usage page shows them to admins only.

## Apollo Usage page

Sidebar → Admin → **Usage** → **Apollo credits** tab (OPERATOR and ADMIN), like the AI tab but for Apollo:

- **Live, from Apollo (free calls, account-wide):** credit balance for the billing cycle per credit type
  (`POST /usage_stats/credit_usage_stats`) and the rate limits of the endpoints LeadPilot uses, per minute, hour
  and day (`POST /usage_stats/api_usage_stats`). These include usage outside LeadPilot. A key whose scope lacks the
  usage endpoints shows a message instead (a master key or a key with those endpoints works).
- **Warnings** when less than 10% of the credits or of a rate-limit window is left, and when nothing is left.
- **LeadPilot's own spend** from the `apollo_calls` ledger for 7/30/90 days: credits (search vs enrichment), calls,
  failed and rate-limited calls, credits per day, by endpoint, by search, and the 25 latest calls with errors.
  Non-admins see only their own searches; admins also see the filter tests.

## Contacts (people to email)

Each search has a **Contacts** section that sets who to look for at every relevant company: job titles
(optional, e.g. "ceo", "it head"), seniority levels (default owner, founder, C-suite, director), whether similar
titles count, and how many people per company (1-5, default 2). Code: `src/modules/company-search/contacts.ts`,
`src/modules/apollo/people.ts`, UI `src/components/companies/contacts-panel.tsx`.

Two separate steps on the run page, so credits are never spent by accident:

| Step                                        | Apollo endpoint                                                                        | Cost                                                          | What you get                                                                    |
| ------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Find contacts (free)**                    | `POST /mixed_people/api_search`, one call per relevant company, filtered by its domain | 0 credits                                                     | First name, masked last name, title, whether Apollo has an email                |
| **Reveal** (selected, or all with an email) | `POST /people/bulk_match`, batches of 10                                               | 1 credit per person (Apollo's `credits_consumed` is recorded) | Full name, **work email** and its status, LinkedIn URL, seniority, city/country |

- The reveal button shows the cost before you click; the server never reveals more people than `maxCredits`.
- Contact credits are counted on the run (`contact_credits`) and in the Apollo call ledger (Apollo Usage page),
  separate from the run's company credit cap.
- Personal emails and phone numbers are **not** requested (`reveal_personal_emails` / `reveal_phone_number` are
  false). Mobile numbers need Apollo's asynchronous webhook flow and extra credits per number; not built.
- One find or reveal job per run at a time. A job interrupted by a restart is marked failed at start-up; start it
  again, nothing already found or revealed is lost.
- **Excel:** revealed people appear on a **Contacts** sheet (company, website, name, title, seniority, email,
  email status, LinkedIn, city, country, `Source: Apollo.io`, `Retrieved On`). By default only emails Apollo rates
  `verified` or `likely` are exported; `export.xlsx?emails=all` includes the rest.

### Personal-data safeguards

- **Do-not-contact list** (`/companies/do-not-contact`, per user): an e-mail address or a whole domain. Listed
  people are never looked up (domains), shown, revealed or exported. From a run, "Do not contact" adds a revealed
  person's address.
- **Delete** on a person removes them from every run (for removal requests).
- **Retention:** people not found, revealed or exported for 12 months are deleted (at start-up and before each
  find job).
- Access: OPERATOR and above, only through runs the user can see (owner, or admin).
- LeadPilot does not send email. Export the list and use your own mail tool, with an unsubscribe option and the
  rules of the recipients' countries (for example GDPR in the EU, CAN-SPAM in the US).

### Contacts API

| Method     | Path                                               | Body / notes                                            |
| ---------- | -------------------------------------------------- | ------------------------------------------------------- |
| GET        | `/api/company-search-runs/:id/contacts`            | Job status, counters, people (suppressed ones left out) |
| POST       | `/api/company-search-runs/:id/contacts/find`       | Starts the free search (finished runs only)             |
| POST       | `/api/company-search-runs/:id/contacts/reveal`     | `{ contactIds?: uuid[], maxCredits: 1-500 }`            |
| DELETE     | `/api/company-search-runs/:id/contacts/:contactId` | Deletes the person everywhere                           |
| GET / POST | `/api/contact-suppressions`                        | List / add `{ value, reason? }`                         |
| DELETE     | `/api/contact-suppressions/:id`                    | Remove an entry                                         |

## Not yet implemented

- Mobile/direct phone numbers for contacts (needs Apollo's webhook flow; check the plan's phone credits first).
- Sending email from LeadPilot (by design: export only).
- Technologies are filled only when Apollo has them for a company (none came back for the company checked live).

## Verified against the live API (2026-11-28)

A live check run on that date (about 2 credits; the live test file was removed on 2026-11-30): the key is accepted, a
filtered search returns a narrowed result set, and enrichment returns the company. Two behaviours the docs do not
spell out were found this way and are handled:

- In a JSON body, filters must use plain names (`q_organization_keyword_tags`, `organization_locations`, ...) and
  nested objects for ranges (`revenue_range: { min, max }`). The bracketed query-string names from the docs are
  silently ignored, which returns Apollo's whole database ("zoho" matched 27 million companies instead of 1,081 in
  India). `toApolloSearchParams` emits the plain form, and a unit test keeps brackets out.
- Enrichment returns revenue as `organization_revenue` (not `annual_revenue`); the parser reads both.
- Companies already saved in the Apollo workspace come back under `accounts` (with the company id in
  `organization_id`), net-new ones under `organizations`; both are read.
