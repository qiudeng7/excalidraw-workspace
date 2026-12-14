// 验证管理后台 /admin/settings 的 OIDC 身份源表单可不选图标创建，之后编辑并上传图标。
// 管理 API 使用浏览器内替身，不覆盖后端持久化或 OIDC 登录。
import type { OidcProviderRecord } from "../../shared/oidc";
import { expect, test } from "./fixtures";

test("在管理后台不选图标可创建自定义身份源，之后可编辑并上传图标", async ({
  page,
  workspace: _workspace,
}) => {
  let provider: OidcProviderRecord | null = null;
  const uploads: { dataUrl: string }[] = [];

  await page.route("**/api/admin/settings", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { registrationEnabled: true } });
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON();

      return route.fulfill({
        json: { registrationEnabled: Boolean(body?.registrationEnabled) },
      });
    }

    return route.abort("failed");
  });
  await page.route("**/api/admin/oidc-providers**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (method === "GET")
      return route.fulfill({ json: { providers: provider ? [provider] : [] } });
    if (method === "POST") {
      const body = route.request().postDataJSON();

      provider = {
        ...body,
        iconUrl: null,
        createdAt: "2026-11-24T00:00:00.000Z",
        updatedAt: "2026-11-24T00:00:00.000Z",
      };

      return route.fulfill({ json: { provider } });
    }

    if (method === "PATCH") {
      const body = route.request().postDataJSON();

      provider = { ...provider!, ...body };

      return route.fulfill({ json: { provider } });
    }

    if (method === "PUT" && url.pathname.endsWith("/icon")) {
      uploads.push(route.request().postDataJSON());
      provider = { ...provider!, iconUrl: "/oidc/gitlab.svg" };

      return route.fulfill({ json: { provider } });
    }

    return route.abort("failed");
  });

  await page.goto("/admin/settings");
  await expect(
    page.getByRole("heading", { name: "站点与登录配置", level: 1 }),
  ).toBeVisible();
  await page.getByRole("button", { name: "新建身份源", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "新建身份源", exact: true });

  await dialog.getByLabel("类型").selectOption("custom");
  await dialog.getByLabel("显示名称").fill("公司账号");
  await dialog.getByLabel("Issuer").fill("https://id.example.test");
  await dialog.getByLabel("客户端 ID").fill("client-1");
  await dialog.getByLabel("客户端密钥").fill("secret-1");
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(dialog).toBeHidden();

  const row = page.locator("tr", { hasText: "公司账号" });

  await expect(row).toBeVisible();
  await expect(row.locator("img")).toHaveCount(0);
  await row.getByRole("button", { name: "编辑", exact: true }).click();
  const editDialog = page.getByRole("dialog", {
    name: "编辑身份源",
    exact: true,
  });
  const dataUrl =
    "data:image/svg+xml;base64," +
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"/>',
    ).toString("base64");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    editDialog.getByRole("button", { name: "选择图片", exact: true }).click(),
  ]);

  await chooser.setFiles({
    name: "logo.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"/>',
    ),
  });
  await expect(editDialog.locator("img")).toHaveAttribute("src", dataUrl);
  await editDialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(editDialog).toBeHidden();
  await expect(row.locator("img")).toHaveAttribute("src", "/oidc/gitlab.svg");
  expect(uploads).toEqual([{ dataUrl }]);
});
