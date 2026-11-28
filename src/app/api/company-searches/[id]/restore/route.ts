import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { setSearchArchived } from "@/modules/company-search/service";

export const POST = userRoute("OPERATOR", async ({ db, actor, params }) =>
  setSearchArchived(db, actor, uuidParam.parse(params.id), false),
);
