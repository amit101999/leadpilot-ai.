import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { resumeRun } from "@/modules/company-search/service";

export const POST = userRoute("OPERATOR", async ({ db, actor, params }) =>
  resumeRun(db, actor, uuidParam.parse(params.id)),
);
