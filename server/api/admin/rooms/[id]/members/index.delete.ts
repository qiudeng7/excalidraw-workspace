import { adminClearRoomMembers } from "#server/db/admin-collaboration";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);

  await adminClearRoomMembers(resourceId(event), event, adminUser);

  return json({ ok: true });
});
