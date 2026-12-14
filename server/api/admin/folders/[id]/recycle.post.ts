import { adminRecycleFolder } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const folder = await adminRecycleFolder(
    resourceId(event),
    event.context.cloudflare?.env?.CANVAS_ROOMS,
  );

  if (!folder) return fail(404, "NOT_FOUND", "文件夹不存在或当前状态不可回收");

  return json({ folder });
});
