import { listAdminRecycleBin } from "#server/db/admin-collaboration";
import { parsePageParams, queryString } from "#server/utils/admin-query";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const params = parsePageParams(event);
  const kind = queryString(event, "kind");

  if (kind && kind !== "workspace" && kind !== "folder" && kind !== "canvas")
    return fail(400, "INVALID_KIND", "回收项目类型无效");

  return json(
    await listAdminRecycleBin({
      ...params,
      kind: kind || undefined,
      userId: queryString(event, "userId") || undefined,
    }),
  );
});
