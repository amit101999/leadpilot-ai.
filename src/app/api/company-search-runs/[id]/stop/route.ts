import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { stopRun } from "@/modules/company-search/service";

/** Ends the run; companies found so far are kept and can be exported. */
export const POST = userRoute("OPERATOR", async ({ db, actor, params }) =>
  stopRun(db, actor, uuidParam.parse(params.id)),
);
