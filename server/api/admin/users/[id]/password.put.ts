import { resetAdminUserPassword } from "#server/db/admin-access";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { hashPassword } from "#server/utils/passwords";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));

  if (
    typeof data.password !== "string" ||
    data.password.length < 12 ||
    data.password.length > 256
  )
    return fail(400, "INVALID_PASSWORD", "密码需为 12–256 个字符");
  const updated = await resetAdminUserPassword(
    resourceId(event),
    await hashPassword(data.password),
  );

  if (!updated) return fail(404, "NOT_FOUND", "账户不存在");

  return json({ updated: true });
});
