import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { getFetchState, requestFetch } from "@/modules/fetch-requests/service";
import { getProviders } from "@/modules/providers";

/** "Fetch jobs": asks the Claude routine to fetch this profile's new Upwork jobs now. Owner only. */
export const POST = userRoute("OPERATOR", async ({ db, actor, params, requestId }) =>
  requestFetch(db, getProviders(), actor, uuidParam.parse(params.id), requestId),
);

/** The button's state: whether this user can fetch, the newest request and the cooldown. */
export const GET = userRoute("VIEWER", async ({ db, actor, params }) =>
  getFetchState(db, getProviders(), actor, uuidParam.parse(params.id)),
);
