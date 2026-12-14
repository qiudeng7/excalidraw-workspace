import { adminPurgeFolder } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));

  if (data.confirm !== true)
    return fail(400, "CONFIRM_REQUIRED", "请确认彻底删除，此操作不可恢复");
  const purged = await adminPurgeFolder(
    resourceId(event),
    event.context.cloudflare?.env?.CANVAS_ROOMS,
  );

  if (!purged) return fail(404, "NOT_FOUND", "文件夹不存在");

  return json({});
});
