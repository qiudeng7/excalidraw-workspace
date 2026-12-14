import { updateAccountName } from "#server/db/accounts";
import { defineApiHandler } from "#server/utils/api";
import { requireUser } from "#server/utils/auth";
import { assertOwner, body, fail, json, name } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  const user = await requireUser(event);
  const req = apiRequest(event);

  assertOwner(req, user.id, "x-account-owner");
  const data = await body(req);
  const nextName = name(data.name);
  const updated = await updateAccountName(user.id, nextName);

  if (!updated) return fail(404, "NOT_FOUND", "账户不存在");

  return json({ user: updated });
});
