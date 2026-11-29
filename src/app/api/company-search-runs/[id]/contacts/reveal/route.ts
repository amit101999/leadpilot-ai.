import { parseJson, userRoute } from "@/lib/http/api";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { uuidParam } from "@/lib/validation/common";
import { revealInputSchema, startRevealContacts } from "@/modules/company-search/contacts";

/**
 * Reveals work emails (1 Apollo credit per person). Body: { contactIds?, maxCredits }; never more people than
 * maxCredits. Runs in the background.
 */
export const POST = userRoute("OPERATOR", async ({ req, db, actor, params }) => {
  await enforceRateLimit(db, RATE_LIMITS.runCreate, `contacts-reveal:${actor.id}`);
  const input = await parseJson(req, revealInputSchema);
  const { people } = await startRevealContacts(db, actor, uuidParam.parse(params.id), input);
  return { people, maxCredits: people };
});
