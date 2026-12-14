import { listAdminUsers } from "#server/db/admin-access";
import { parsePageParams, queryString } from "#server/utils/admin-query";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const params = parsePageParams(event);
  const users = await listAdminUsers({
    ...params,
    role: queryString(event, "role") || undefined,
    provider: queryString(event, "provider") || undefined,
  });

  return json(users);
});
