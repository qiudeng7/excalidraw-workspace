import { getRouterParam } from "h3";
import { adminResetLibrary } from "#server/db/admin-content";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const userId = getRouterParam(event, "userId", { decode: true });

  if (!userId) return fail(400, "INVALID_ID", "用户标识无效");
  const data = await body(apiRequest(event));

  if (data.confirm !== true)
    return fail(400, "CONFIRM_REQUIRED", "请确认清空素材库，此操作不可恢复");
  const library = await adminResetLibrary(userId, event);

  if (!library) return fail(404, "NOT_FOUND", "素材库不存在");

  return json({ library });
});
