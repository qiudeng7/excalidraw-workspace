import { getRouterParam } from "h3";
import { adminRemoveRoomVersion } from "#server/db/admin-collaboration";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);
  const versionId = getRouterParam(event, "versionId", { decode: true });

  if (!versionId) return fail(400, "INVALID_ID", "固定版本标识无效");
  await adminRemoveRoomVersion(resourceId(event), versionId, event, adminUser);

  return json({ ok: true });
});
