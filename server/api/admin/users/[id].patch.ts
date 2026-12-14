import { updateAdminUser } from "#server/db/admin-access";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const id = resourceId(event);
  const data = await body(apiRequest(event));
  const patch: { name?: string; email?: string } = {};

  if (data.name !== undefined) {
    if (typeof data.name !== "string")
      return fail(400, "INVALID_NAME", "名称需为 1–100 个字符");
    patch.name = data.name;
  }

  if (data.email !== undefined) {
    if (typeof data.email !== "string")
      return fail(400, "INVALID_EMAIL", "请输入有效邮箱");
    patch.email = data.email;
  }

  if (patch.name === undefined && patch.email === undefined)
    return fail(400, "INVALID_SETTINGS", "至少修改名称或邮箱");
  const user = await updateAdminUser(id, patch);

  if (!user) return fail(404, "NOT_FOUND", "账户不存在");

  return json({ user });
});
