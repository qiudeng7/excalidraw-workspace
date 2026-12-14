import { listAdminRooms } from "#server/db/admin-collaboration";
import { parsePageParams, queryString } from "#server/utils/admin-query";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);
  const params = parsePageParams(event);

  return json(
    await listAdminRooms(
      {
        ...params,
        ownerId: queryString(event, "ownerId") || undefined,
        status: queryString(event, "status") || undefined,
      },
      event,
      adminUser,
    ),
  );
});
