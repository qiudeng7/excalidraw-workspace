import { getAdminUserDetail } from "#server/db/admin-access";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const user = await getAdminUserDetail(resourceId(event));

  if (!user) return fail(404, "NOT_FOUND", "账户不存在");

  return json({ user });
});
