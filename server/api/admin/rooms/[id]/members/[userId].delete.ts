import { getRouterParam } from "h3";
import { adminRemoveRoomMember } from "#server/db/admin-collaboration";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);
  const userId = getRouterParam(event, "userId", { decode: true });

  if (!userId) return fail(400, "INVALID_ID", "用户标识无效");
  await adminRemoveRoomMember(resourceId(event), userId, event, adminUser);

  return json({ ok: true });
});
