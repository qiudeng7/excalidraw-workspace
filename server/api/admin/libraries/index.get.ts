import { listAdminLibraries } from "#server/db/admin-content";
import { parsePageParams } from "#server/utils/admin-query";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);

  return json(await listAdminLibraries(parsePageParams(event)));
});
