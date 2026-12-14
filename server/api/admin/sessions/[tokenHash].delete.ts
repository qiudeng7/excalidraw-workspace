import { getRouterParam } from "h3";
import { deleteAdminSession } from "#server/db/admin-access";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const tokenHash = getRouterParam(event, "tokenHash", { decode: true });

  if (!tokenHash) return fail(400, "INVALID_ID", "会话标识无效");
  if (!(await deleteAdminSession(tokenHash)))
    return fail(404, "NOT_FOUND", "会话不存在");

  return json({ deleted: true });
});
