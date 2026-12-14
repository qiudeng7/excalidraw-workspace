import { getRouterParam } from "h3";
import { adminRemoveRoomLink } from "#server/db/admin-collaboration";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);
  const linkId = getRouterParam(event, "linkId", { decode: true });

  if (!linkId) return fail(400, "INVALID_ID", "分享链接标识无效");
  await adminRemoveRoomLink(resourceId(event), linkId, event, adminUser);

  return json({ ok: true });
});
