import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { removeSuppression } from "@/modules/company-search/contacts";

export const DELETE = userRoute("OPERATOR", async ({ db, actor, params }) =>
  removeSuppression(db, actor, uuidParam.parse(params.id)),
);
