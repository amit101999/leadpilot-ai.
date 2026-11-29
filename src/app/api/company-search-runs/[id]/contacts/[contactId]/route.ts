import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { deleteContact } from "@/modules/company-search/contacts";

/** Deletes the person everywhere (e.g. when they ask to be removed). */
export const DELETE = userRoute("OPERATOR", async ({ db, actor, params }) =>
  deleteContact(db, actor, uuidParam.parse(params.id), uuidParam.parse(params.contactId)),
);
