import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { previewSearch } from "@/modules/company-search/service";
import { getProviders } from "@/modules/providers";

/**
 * "Test filters": how many companies Apollo has for the given criteria (body: { criteria }). Costs 1 Apollo
 * credit per call, so it is rate limited per user.
 */
export const POST = userRoute("OPERATOR", async ({ req, db, actor }) => {
  await enforceRateLimit(db, RATE_LIMITS.runCreate, `company-preview:${actor.id}`);
  return previewSearch(db, actor, getProviders(), await parseJson(req, z.unknown()));
});
