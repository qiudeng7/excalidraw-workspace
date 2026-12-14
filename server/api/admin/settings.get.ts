import { registration } from "#server/db/accounts";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const settings = await registration();

  return json({ registrationEnabled: !!settings?.registrationEnabled });
});
