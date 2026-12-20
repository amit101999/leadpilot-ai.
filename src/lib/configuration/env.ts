import { z } from "zod";

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  APP_BASE_URL: z.url().default("http://localhost:3000"),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  /**
   * Optional single admin login defined by the server settings (no seed, no user management): sign in with this
   * username and password. Both or neither. The app keeps one matching ADMIN user row in sync on login.
   */
  ADMIN_USERNAME: optionalString.pipe(
    z
      .string()
      .regex(/^[A-Za-z0-9._-]{3,64}$/, "use 3-64 letters, digits, '.', '_' or '-'")
      .transform((v) => v.toLowerCase())
      .optional(),
  ),
  ADMIN_PASSWORD: optionalString.pipe(z.string().min(8, "must be at least 8 characters").max(256).optional()),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  RUN_LEASE_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  AI_BATCH_SIZE: z.coerce.number().int().min(1).max(50).default(5),
  AI_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  NOTIFY_BATCH_SIZE: z.coerce.number().int().min(1).max(50).default(5),

  OPENAI_API_KEY: optionalString,
  OPENAI_MODEL: optionalString,
  OPENAI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),

  /** Proposal Studio: model that writes drafts. Falls back to OPENAI_MODEL so job scoring stays unchanged. */
  OPENAI_DRAFT_MODEL: optionalString,
  /** Drafts are longer than scores, so they get their own timeout. */
  OPENAI_DRAFT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(60000),
  /** Embeds past projects and the job text; asked for 1536 dimensions, so it must be a text-embedding-3 model. */
  OPENAI_EMBEDDING_MODEL: z
    .string()
    .trim()
    .regex(/^text-embedding-3-(small|large)$/, "must be text-embedding-3-small or text-embedding-3-large")
    .default("text-embedding-3-small"),
  /** Monthly (UTC calendar month) spend limit for Proposal Studio calls; reaching it blocks further calls. */
  AI_DRAFT_MONTHLY_CAP_USD: z.coerce.number().min(0).max(10000).default(10),
  /** How many past projects are retrieved for each draft. */
  PROPOSAL_TOP_K: z.coerce.number().int().min(1).max(10).default(3),

  /** smtp = any mail server; brevo = Brevo HTTPS API (for hosts that block SMTP ports, e.g. Render free). */
  EMAIL_PROVIDER: z.enum(["smtp", "brevo"]).default("smtp"),
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  /** "true" = TLS from the first byte (usually port 465); "false" = STARTTLS when the server offers it. */
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  /** Sender, e.g. "LeadPilot <alerts@example.com>". */
  EMAIL_FROM: optionalString,
  SMTP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  BREVO_API_KEY: optionalString,
  BREVO_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),

  /** Apollo.io REST API key for company discovery (server only; never sent to the browser). */
  APOLLO_API_KEY: optionalString,
  APOLLO_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),

  /**
   * How many proxies in front of the app append to X-Forwarded-For. The client address is the entry that many
   * places from the end; earlier entries are client-supplied and never trusted. Render: 2 (tested live on
   * 2026-11-24: the last entry rotates between edge servers, the one before it is the client).
   */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(1).max(5).default(2),

  /**
   * "Fetch jobs" button: the Claude cloud routine's API trigger (URL and its per-routine token from claude.ai)
   * and the LeadPilot user whose profiles that routine can fetch (the owner of the routine's import token).
   * All three or none; without them the button reports that fetching is not set up.
   */
  CLAUDE_ROUTINE_FIRE_URL: optionalString.pipe(
    z
      .url()
      .refine((v) => new URL(v).protocol === "https:" && new URL(v).hostname === "api.anthropic.com", {
        message: "must be an https://api.anthropic.com/... routine fire URL",
      })
      .optional(),
  ),
  CLAUDE_ROUTINE_FIRE_TOKEN: optionalString,
  /** The owner's e-mail address, or the ADMIN_USERNAME when the owner is that server-managed admin login. */
  UPWORK_FETCH_OWNER_EMAIL: optionalString.pipe(
    z
      .union([z.email(), z.string().regex(/^[A-Za-z0-9._-]{3,64}$/)], {
        error: "must be an e-mail address or the ADMIN_USERNAME",
      })
      .transform((v) => v.toLowerCase())
      .optional(),
  ),
  CLAUDE_ROUTINE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),

  /** Scheduled (unattended) Upwork syncs get no due profiles until this is "true"; manual syncs always work. */
  UPWORK_SYNC_SCHEDULED_ALLOWED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

/** Settings that are only valid together. A mistake fails the start-up, naming the settings. */
const envSchemaWithGuards = envSchema.superRefine((config, ctx) => {
  if (Boolean(config.ADMIN_USERNAME) !== Boolean(config.ADMIN_PASSWORD)) {
    ctx.addIssue({
      code: "custom",
      path: [config.ADMIN_USERNAME ? "ADMIN_PASSWORD" : "ADMIN_USERNAME"],
      message: "ADMIN_USERNAME and ADMIN_PASSWORD must be set together",
    });
  }
  const fetchSettings = {
    CLAUDE_ROUTINE_FIRE_URL: config.CLAUDE_ROUTINE_FIRE_URL,
    CLAUDE_ROUTINE_FIRE_TOKEN: config.CLAUDE_ROUTINE_FIRE_TOKEN,
    UPWORK_FETCH_OWNER_EMAIL: config.UPWORK_FETCH_OWNER_EMAIL,
  };
  const missing = Object.entries(fetchSettings).filter(([, value]) => !value);
  if (missing.length > 0 && missing.length < 3) {
    for (const [name] of missing) {
      ctx.addIssue({
        code: "custom",
        path: [name],
        message:
          "CLAUDE_ROUTINE_FIRE_URL, CLAUDE_ROUTINE_FIRE_TOKEN and UPWORK_FETCH_OWNER_EMAIL must be set together",
      });
    }
  }
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/**
 * Parses process.env lazily so `next build` does not require
 * runtime secrets. Throws a readable error listing invalid variable *names* only.
 */
export function env(): Env {
  if (cached) return cached;
  const parsed = envSchemaWithGuards.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  cached = parsed.data;
  return cached;
}
