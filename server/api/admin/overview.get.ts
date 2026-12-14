import { adminOverview } from "#server/db/admin-access";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const overview = await adminOverview();

  return json({ overview });
});
