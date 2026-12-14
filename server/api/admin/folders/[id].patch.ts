import { adminRenameFolder } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json, name } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));
  const folder = await adminRenameFolder(resourceId(event), name(data.name));

  if (!folder) return fail(404, "NOT_FOUND", "文件夹不存在");

  return json({ folder });
});
