import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { pauseRun } from "@/modules/company-search/service";

/** A queued run pauses at once, a running one after its current batch. */
export const POST = userRoute("OPERATOR", async ({ db, actor, params }) =>
  pauseRun(db, actor, uuidParam.parse(params.id)),
);
