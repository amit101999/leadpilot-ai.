import { userRoute } from "@/lib/http/api";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { uuidParam } from "@/lib/validation/common";
import { startFindContacts } from "@/modules/company-search/contacts";

/** Free Apollo people search for every relevant company of the run (runs in the background). */
export const POST = userRoute("OPERATOR", async ({ db, actor, params }) => {
  await enforceRateLimit(db, RATE_LIMITS.runCreate, `contacts-find:${actor.id}`);
  const run = await startFindContacts(db, actor, uuidParam.parse(params.id));
  return { status: run.contactsStatus };
});
