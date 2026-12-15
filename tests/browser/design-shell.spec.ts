// 保护画布空间的外壳归属与双主题色卡：独立底部账号卡片、嵌入抽屉去壳、
// 覆盖式对象抽屉与键盘焦点。API 使用本文件隔离替身，不验证真实账号持久化。
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

function rgb(value: string) {
  const trimmed = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);

  if (hex) {
    const digits = hex[1]!;
    const parts =
      digits.length === 3
        ? [...digits].map((digit) => parseInt(digit + digit, 16))
        : (digits.match(/.{2}/g) ?? []).map((pair) => parseInt(pair, 16));

    return parts;
  }

  const match = /^rgba?\(([^)]+)\)$/i.exec(trimmed);

  if (!match) return undefined;

  return match[1]!
    .split("/")[0]!
    .trim()
    .split(/[,\s]+/)
    .slice(0, 3)
    .map(Number);
}

async function tokens(page: Page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const names = [
      "--app-nav",
      "--app-surface",
      "--app-control",
      "--app-overlay",
      "--app-text",
      "--app-muted",
      "--app-divider",
      "--app-outline",
      "--app-disabled-bg",
      "--app-disabled-fg",
      "--app-scrim",
      "--app-brand",
      "--app-hover",
      "--app-pressed",
    ];

    return Object.fromEntries(
      names.map((name) => [name, style.getPropertyValue(name).trim()]),
    );
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`${theme} 主题中性色 RGB 相等且主色使用薄荷`, async ({
    page,
    workspace: f,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const trigger = page.getByRole("button", {
      name: "账号菜单",
      exact: true,
    });

    await trigger.click();
    const menu = page.getByRole("menu", { name: "账号菜单", exact: true });

    await menu
      .getByRole("menuitemradio", {
        name: theme === "dark" ? "深色" : "浅色",
        exact: true,
      })
      .click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const values = await tokens(page);

    for (const name of [
      "--app-nav",
      "--app-surface",
      "--app-control",
      "--app-overlay",
      "--app-text",
      "--app-muted",
      "--app-divider",
      "--app-outline",
      "--app-disabled-bg",
      "--app-disabled-fg",
      "--app-scrim",
      "--app-hover",
      "--app-pressed",
    ]) {
      const parts = rgb(values[name]!);

      expect(parts, `${name} 应为可解析的中性色`).toBeTruthy();
      expect(parts![0], `${name} 的 R/G/B 必须相等`).toBe(parts![1]);
      expect(parts![1], `${name} 的 R/G/B 必须相等`).toBe(parts![2]);
    }

    expect(values["--app-surface"]).toBe(
      theme === "dark" ? "#191919" : "#ffffff",
    );
    expect(values["--app-nav"]).toBe(theme === "dark" ? "#161616" : "#f7f7f7");
    expect(values["--app-brand"]).toBe(
      theme === "dark" ? "#c3e9e4" : "#176b62",
    );
    const account = page.locator(".sidebar-bottom .account-trigger");

    await expect(account).toContainText(f.mock.user.name);
    await expect(account).toContainText(f.mock.user.email);
    await page.keyboard.press("Escape");
    const screenshot = testInfo.outputPath(`standalone-${theme}-1440.png`);

    await page.screenshot({ path: screenshot });
    await testInfo.attach(`${theme} 主题独立外壳`, {
      path: screenshot,
      contentType: "image/png",
    });
  });
}

test("独立外壳底部是完整用户卡片，菜单向上展开并保持键盘焦点", async ({
  page,
  workspace: f,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const trigger = page.getByRole("button", {
    name: "账号菜单",
    exact: true,
  });

  await expect(trigger).toBeVisible();
  const avatar = await trigger.locator(".avatar").boundingBox();

  expect(Math.round(avatar!.width)).toBe(32);
  expect(Math.round(avatar!.height)).toBe(32);
  const card = await trigger.boundingBox();
  const sidebarBox = await page.locator(".workspace-sidebar").boundingBox();

  expect(Math.round(card!.height)).toBeGreaterThanOrEqual(52);
  expect(sidebarBox!.width).toBeLessThanOrEqual(240);
  expect(card!.width).toBeGreaterThanOrEqual(220);
  await trigger.click();
  const menu = page.getByRole("menu", { name: "账号菜单", exact: true });

  await expect(menu).toBeVisible();
  await expect(
    menu.getByRole("menuitemradio", { name: "浅色", exact: true }),
  ).toBeFocused();
  const bounds = await menu.boundingBox();
  const triggerBox = await trigger.boundingBox();

  expect(bounds!.width).toBeGreaterThanOrEqual(224);
  expect(bounds!.width).toBeLessThanOrEqual(280);
  expect(triggerBox!.y - (bounds!.y + bounds!.height)).toBeGreaterThanOrEqual(
    4,
  );
  expect(triggerBox!.y - (bounds!.y + bounds!.height)).toBeLessThanOrEqual(8);
  const itemTexts = await menu
    .locator(":scope > button")
    .evaluateAll((buttons) => buttons.map((button) => button.textContent));

  expect(itemTexts.slice(-3).map((text) => text?.trim())).toEqual([
    "设置",
    "管理后台",
    "退出登录",
  ]);
  await page.keyboard.press("End");
  await expect(
    menu.getByRole("menuitem", { name: "退出登录", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Home");
  await expect(
    menu.getByRole("menuitemradio", { name: "浅色", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  const screenshot = testInfo.outputPath("account-menu-1440.png");

  await trigger.click();
  await page.screenshot({ path: screenshot });
  await testInfo.attach("独立账号菜单", {
    path: screenshot,
    contentType: "image/png",
  });
});

test("嵌入态默认收起抽屉，打开后覆盖内容区且去掉品牌版本账号外观与退出", async ({
  page,
  workspace: _workspace,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?embed=1");
  await expect(page.locator(".excalidraw")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "打开画布列表", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#workspace-sidebar")).toHaveCount(0);
  const contentBox = await page.locator(".draw-content").boundingBox();
  const editorBox = await page.locator(".excalidraw").boundingBox();

  await page.getByRole("button", { name: "打开画布列表", exact: true }).click();
  const drawer = page.locator("#workspace-sidebar");

  await expect(drawer).toBeVisible();
  await expect(page.getByTestId("workspace-search-entry")).toBeFocused();
  expect(
    await drawer.evaluate((element) => getComputedStyle(element).position),
  ).toBe("absolute");
  const drawerBox = await drawer.boundingBox();
  const pageBox = await page.locator(".draw-page").boundingBox();

  expect(Math.round(drawerBox!.width)).toBe(
    Math.min(320, Math.round(pageBox!.width) - 32),
  );
  expect(await page.locator(".draw-content").boundingBox()).toEqual(contentBox);
  expect(await page.locator(".excalidraw").boundingBox()).toEqual(editorBox);
  await expect(page.locator(".workspace-brand")).toHaveCount(0);
  await expect(page.locator(".app-version")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "GitHub 仓库" })).toHaveCount(0);
  await expect(page.locator(".account-trigger")).toHaveCount(0);
  await expect(drawer.getByText("画布空间", { exact: true })).toHaveCount(0);
  await expect(drawer.getByText("退出登录", { exact: true })).toHaveCount(0);
  await expect(drawer.getByRole("group", { name: "外观主题" })).toHaveCount(0);
  await expect(page.locator(".App-toolbar").first()).toBeVisible();
  const screenshot = testInfo.outputPath("embed-drawer-1440.png");

  await page.screenshot({ path: screenshot });
  await testInfo.attach("嵌入画布抽屉", {
    path: screenshot,
    contentType: "image/png",
  });
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "打开画布列表", exact: true }),
  ).toBeFocused();
  await page.getByRole("button", { name: "打开画布列表", exact: true }).click();
  const canvasRow = page.locator(
    '[data-directory-key="canvas:test-canvas"] .canvas-name',
  );

  await expect(canvasRow).toBeVisible();
  await canvasRow.click();
  await expect(page.locator("#workspace-sidebar")).toHaveCount(0);
  await expect(
    page.locator('.canvas-tabs [role="tab"][aria-selected="true"]'),
  ).toBeFocused();
  await page.locator(".header-more summary").click();
  const adminLink = page
    .locator(".header-more")
    .getByRole("link", { name: "管理后台（新窗口）", exact: true });

  await expect(adminLink).toBeVisible();
  await expect(adminLink).toHaveAttribute(
    "href",
    `${new URL(page.url()).origin}/admin`,
  );
  await expect(adminLink).toHaveAttribute("target", "_blank");
  await expect(adminLink).toHaveAttribute("rel", /noopener/);
  await expect(adminLink).toHaveAttribute("rel", /noreferrer/);
  await page
    .locator(".header-more")
    .getByRole("button", { name: "设置", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "设置", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "关闭设置", exact: true }).click();
});

test("390 与 320 宽度下独立侧栏转为覆盖抽屉且页面不横向滚动", async ({
  page,
  workspace: f,
}, testInfo) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.locator(".excalidraw")).toBeVisible();
    await expect(page.locator("#workspace-sidebar")).toHaveCount(0);
    await page
      .getByRole("button", { name: "切换工作空间侧边栏", exact: true })
      .click();
    const drawer = page.locator("#workspace-sidebar");

    await expect(drawer).toBeVisible();
    expect(
      await drawer.evaluate((element) => getComputedStyle(element).position),
    ).toBe("absolute");
    expect((await drawer.boundingBox())!.width).toBeLessThanOrEqual(
      Math.min(320, width - 32),
    );
    await expect(
      page.locator(".sidebar-bottom .account-trigger"),
    ).toContainText(f.mock.user.email);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width === 390) {
      const screenshot = testInfo.outputPath("standalone-drawer-390.png");

      await page.screenshot({ path: screenshot });
      await testInfo.attach("390 宽度对象抽屉", {
        path: screenshot,
        contentType: "image/png",
      });
    }

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: "切换工作空间侧边栏",
        exact: true,
      }),
    ).toBeFocused();
  }
});
