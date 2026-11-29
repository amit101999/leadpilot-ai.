/**
 * Start-up work for the Node.js runtime, loaded only from src/instrumentation.ts when NEXT_RUNTIME is "nodejs",
 * so none of it (database, OpenAI, node:crypto) is bundled into the Edge runtime.
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export async function registerNode(): Promise<void> {
  if (process.env.E2E_FAKE_PROVIDERS === "1") {
    let host = "";
    try {
      host = new URL(process.env.APP_BASE_URL ?? "").hostname;
    } catch {
      // An invalid or missing APP_BASE_URL is not localhost.
    }
    if (!LOCAL_HOSTS.has(host)) {
      throw new Error("E2E_FAKE_PROVIDERS=1 is only allowed when APP_BASE_URL is a localhost address");
    }
    const [{ installTestProviders }, { createFakeProviders }] = await Promise.all([
      import("@/modules/providers"),
      import("../tests/fakes/providers"),
    ]);
    installTestProviders(createFakeProviders());
  }
  if (process.env.MIGRATE_ON_START === "true") {
    const { runMigrations } = await import("@/lib/database/migrate-on-start");
    await runMigrations();
  }
  // Company searches interrupted by a restart or a free-plan sleep continue on their own once their lease has
  // expired. In the background: an unreachable database must not block start-up.
  void recoverCompanySearches();
}

async function recoverCompanySearches(): Promise<void> {
  try {
    const [{ getDb }, { recoverCompanySearchRuns }] = await Promise.all([
      import("@/lib/database/client"),
      import("@/modules/company-search/executor"),
    ]);
    await recoverCompanySearchRuns(getDb());
    const { purgeStaleContacts, recoverContactJobs } = await import("@/modules/company-search/contacts");
    await recoverContactJobs(getDb());
    await purgeStaleContacts(getDb());
  } catch (error) {
    const { logger } = await import("@/lib/logging/logger");
    logger.warn(
      { err: error instanceof Error ? error.message : String(error) },
      "Company search recovery skipped",
    );
  }
}
