// 保护账号菜单（外观主题切换、设置入口、管理员管理后台入口）与设置面板四栏结构（通用含昵称与密码修改）。
// 使用浏览器内 API 替身验证真实交互与布局；不覆盖服务端持久化。
import { test, expect, categories } from "./fixtures";

for (const accountRole of ["user", "admin"] as const) {
  test.describe(accountRole, () => {
    test.use({ accountRole });
    for (const width of [1280, 320]) {
      test(`${width}px 账号菜单含外观主题与设置入口，设置面板四栏且通用页可改昵称`, async ({
        page,
        workspace: f,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        const trigger = page.getByRole("button", {
          name: "账号菜单",
          exact: true,
        });

        if (!(await trigger.isVisible()))
          await page
            .getByRole("button", { name: "切换工作空间侧边栏", exact: true })
            .click();
        await expect(
          page.locator(".sidebar-bottom").getByRole("button", {
            name: "设置",
            exact: true,
          }),
        ).toHaveCount(0);
        await trigger.click();
        const menu = page.getByRole("menu", { name: "账号菜单", exact: true });

        await expect(menu).toBeVisible();
        await expect(
          menu.getByRole("menuitemradio", { name: "浅色", exact: true }),
        ).toBeVisible();
        await expect(
          menu.getByRole("menuitemradio", { name: "深色", exact: true }),
        ).toBeVisible();
        await expect(
          menu.getByRole("menuitemradio", { name: "跟随系统", exact: true }),
        ).toBeVisible();
        await menu
          .getByRole("menuitemradio", { name: "深色", exact: true })
          .click();
        await expect(page.locator("html")).toHaveAttribute(
          "data-theme",
          "dark",
        );
        await menu
          .getByRole("menuitemradio", { name: "跟随系统", exact: true })
          .click();
        const adminEntry = menu.getByRole("menuitem", {
          name: "管理后台",
          exact: true,
        });

        if (accountRole === "admin") await expect(adminEntry).toBeVisible();
        else await expect(adminEntry).toHaveCount(0);
        await menu.getByRole("menuitem", { name: "设置", exact: true }).click();
        await expect(f.dialog).toBeVisible();

        const tabs = f.dialog.getByRole("tab");
        const tab = (name: string) =>
          f.dialog.getByRole("tab", { name, exact: true });

        await expect(tabs).toHaveText(categories);
        await expect(tab("通用")).toHaveAttribute("aria-selected", "true");
        await expect(
          f.dialog.getByRole("tab", { name: "账号", exact: true }),
        ).toHaveCount(0);
        await expect(
          f.dialog.getByRole("tab", { name: "系统设置", exact: true }),
        ).toHaveCount(0);
        await expect(f.dialog.getByLabel("昵称", { exact: true })).toHaveValue(
          f.mock.user.name,
        );
        await expect(
          f.dialog.getByLabel("原密码", { exact: true }),
        ).toBeVisible();
        await f.dialog.getByLabel("昵称", { exact: true }).fill("新测试昵称");
        await f.dialog
          .getByRole("button", { name: "保存昵称", exact: true })
          .click();
        await expect(f.dialog.getByText("昵称已更新")).toBeVisible();
        await expect(trigger).toContainText("新测试昵称");
        await tab("通用").focus();
        await page.keyboard.press("ArrowDown");
        await expect(tab("编辑器")).toBeFocused();
        await expect(tab("编辑器")).toHaveAttribute("aria-selected", "true");
        await page.keyboard.press("End");
        await expect(tab("调试")).toBeFocused();
        await page.keyboard.press("Home");
        await expect(tab("通用")).toBeFocused();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.keyboard.press("Escape");
        await expect(f.dialog).toBeHidden();
      });
    }
  });
}
