// 保护独立管理后台 /admin 的权限拦截、账号菜单入口、概览、用户编辑、画布只读预览与复制、协作房间内联管理、全站回收站、存储清理与窄屏抽屉。
// 使用浏览器内 API 替身与真实 Chromium/Excalidraw 渲染；后端持久化由 admin-access/admin-resources 集成测试覆盖。
import type {
  AdminCanvasDetail,
  AdminCanvasPreview,
  AdminCanvasSummary,
  AdminCleanupReport,
  AdminOverview,
  AdminRecycleBinItem,
  AdminRoomDetail,
  AdminRoomSummary,
  AdminUserDetail,
  AdminUserSummary,
} from "../../shared/admin";
import { expect, test } from "./fixtures";

const NOW = "2026-12-14T10:00:00.000Z";

async function installAdminMock(page: import("@playwright/test").Page) {
  const aliceUser: AdminUserSummary = {
    id: "user-alice",
    email: "alice@example.test",
    name: "爱丽丝",
    role: "user",
    provider: "local",
    issuer: null,
    subject: null,
    createdAt: NOW,
    workspaceCount: 1,
    canvasCount: 1,
    activeSessionCount: 1,
  };
  const aliceCanvas: AdminCanvasSummary = {
    id: "canvas-alice",
    name: "系统拓扑图",
    workspaceId: "space-alice",
    workspaceName: "爱丽丝空间",
    userId: "user-alice",
    ownerEmail: "alice@example.test",
    ownerName: "爱丽丝",
    parentId: null,
    revision: 3,
    objectKey: "snapshots/canvas-alice.json",
    syncMode: "collaborative",
    roomEpoch: "epoch-1",
    pinned: false,
    status: "active",
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
  const roomDetail: AdminRoomDetail = {
    canvasId: "canvas-alice",
    name: "系统拓扑图",
    workspaceId: "space-alice",
    workspaceName: "爱丽丝空间",
    ownerId: "user-alice",
    ownerEmail: "alice@example.test",
    ownerName: "爱丽丝",
    epoch: "epoch-1",
    seq: 7,
    accessRevision: 4,
    deleted: false,
    recycledAt: null,
    elementCount: 1,
    members: [
      {
        id: "mem-1",
        userId: "user-bob",
        name: "鲍勃",
        role: "editor",
        viewMode: "live",
      },
    ],
    links: [
      {
        id: "link-12345678",
        role: "viewer",
        viewMode: "latest",
        requireLogin: false,
        expiresAt: null,
      },
    ],
    versions: [
      {
        id: "ver-1",
        label: "里程碑 v1",
        name: "系统拓扑图",
        epoch: "epoch-1",
        seq: 5,
        createdAt: NOW,
        createdBy: "user-alice",
        sceneKey: "collaboration/canvas-alice/ver-1",
        fileCount: 0,
      },
    ],
    files: [],
  };
  let recycleItems: AdminRecycleBinItem[] = [
    {
      kind: "canvas",
      id: "canvas-recycled-1",
      name: "旧草稿图",
      userId: "user-alice",
      ownerEmail: "alice@example.test",
      ownerName: "爱丽丝",
      workspaceId: "space-alice",
      workspaceName: "爱丽丝空间",
      deletedAt: NOW,
      expiresAt: "2027-01-13T10:00:00.000Z",
      expired: false,
    },
  ];
  const overview = (): AdminOverview => ({
    users: 2,
    activeSessions: 2,
    rateLimits: 1,
    oidcProviders: 1,
    enabledOidcProviders: 1,
    registrationEnabled: true,
    workspaces: 2,
    recycledWorkspaces: 0,
    folders: 1,
    recycledFolders: 0,
    canvases: 2,
    recycledCanvases: recycleItems.length,
    collaborativeRooms: 1,
    libraries: 2,
    activeCanvasSessions: 1,
    recycleBinTotal: recycleItems.length,
  });
  const calls: string[] = [];

  await page.route("**/api/admin/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/admin/, "");
    const key = `${request.method()} ${path}`;

    calls.push(key);
    if (key === "GET /overview")
      return route.fulfill({ json: { overview: overview() } });
    if (key === "GET /users")
      return route.fulfill({
        json: { items: [aliceUser], total: 1, page: 1, pageSize: 20 },
      });
    if (key === "GET /users/user-alice") {
      const detail: AdminUserDetail = {
        ...aliceUser,
        workspaces: [
          {
            id: "space-alice",
            name: "爱丽丝空间",
            userId: "user-alice",
            ownerEmail: aliceUser.email,
            ownerName: aliceUser.name,
            catalogRevision: 1,
            folderCount: 0,
            canvasCount: 1,
            status: "active",
            deleting: false,
            deletedAt: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
        recentCanvases: [aliceCanvas],
        sessions: [],
        library: null,
      };

      return route.fulfill({ json: { user: detail } });
    }

    if (key === "PATCH /users/user-alice") {
      const payload = request.postDataJSON();

      if (payload?.name) aliceUser.name = payload.name;
      if (payload?.email) aliceUser.email = payload.email;

      return route.fulfill({ json: { user: aliceUser } });
    }

    if (key === "GET /canvases")
      return route.fulfill({
        json: { items: [aliceCanvas], total: 1, page: 1, pageSize: 20 },
      });
    if (key === "GET /canvases/canvas-alice") {
      const detail: AdminCanvasDetail = {
        ...aliceCanvas,
        migrationEpoch: null,
        recycleRevision: 0,
        recyclePending: false,
        hasRoom: true,
        roomSummary: {
          epoch: roomDetail.epoch,
          seq: roomDetail.seq,
          memberCount: roomDetail.members.length,
          linkCount: roomDetail.links.length,
          versionCount: roomDetail.versions.length,
          fileCount: roomDetail.files.length,
          deleted: false,
          recycledAt: null,
        },
      };

      return route.fulfill({ json: { canvas: detail } });
    }

    if (key === "GET /canvases/canvas-alice/preview") {
      const preview: AdminCanvasPreview = {
        canvas: {
          id: aliceCanvas.id,
          name: aliceCanvas.name,
          workspaceId: aliceCanvas.workspaceId,
          workspaceName: aliceCanvas.workspaceName,
          userId: aliceCanvas.userId,
          ownerName: aliceCanvas.ownerName,
          ownerEmail: aliceCanvas.ownerEmail,
          syncMode: aliceCanvas.syncMode,
          status: aliceCanvas.status,
          updatedAt: aliceCanvas.updatedAt,
        },
        scene: {
          elements: [
            {
              id: "rect-preview",
              type: "rectangle",
              x: 40,
              y: 40,
              width: 160,
              height: 90,
              angle: 0,
              strokeColor: "#1e1e1e",
              backgroundColor: "transparent",
              fillStyle: "solid",
              strokeWidth: 2,
              strokeStyle: "solid",
              roughness: 0,
              opacity: 100,
              groupIds: [],
              frameId: null,
              index: "a0",
              roundness: null,
              seed: 1,
              version: 1,
              versionNonce: 1,
              isDeleted: false,
              boundElements: null,
              updated: 1,
              link: null,
              locked: false,
            },
          ],
          appState: { viewBackgroundColor: "#ffffff" },
          files: {},
        },
      };

      return route.fulfill({ json: preview });
    }

    if (key === "POST /canvases/canvas-alice/copy") {
      const payload = request.postDataJSON();

      return route.fulfill({
        json: {
          canvas: {
            id: "canvas-copied-1",
            workspaceId: payload.workspaceId,
            name: payload.name || `${aliceCanvas.name}（副本）`,
            revision: 1,
            createdAt: NOW,
            updatedAt: NOW,
          },
        },
      });
    }

    if (key === "GET /rooms") {
      const item: AdminRoomSummary = {
        canvasId: roomDetail.canvasId,
        name: roomDetail.name,
        workspaceId: roomDetail.workspaceId,
        workspaceName: roomDetail.workspaceName,
        ownerId: roomDetail.ownerId,
        ownerEmail: roomDetail.ownerEmail,
        ownerName: roomDetail.ownerName,
        syncMode: "collaborative",
        epoch: roomDetail.epoch,
        seq: roomDetail.seq,
        memberCount: roomDetail.members.length,
        linkCount: roomDetail.links.length,
        versionCount: roomDetail.versions.length,
        fileCount: roomDetail.files.length,
        roomStatus: "active",
        updatedAt: NOW,
      };

      return route.fulfill({
        json: { items: [item], total: 1, page: 1, pageSize: 20 },
      });
    }

    if (key === "GET /rooms/canvas-alice")
      return route.fulfill({ json: { room: roomDetail } });
    if (key === "DELETE /rooms/canvas-alice/members/user-bob") {
      roomDetail.members = [];

      return route.fulfill({ json: { ok: true } });
    }

    if (key === "DELETE /rooms/canvas-alice/links/link-12345678") {
      roomDetail.links = [];

      return route.fulfill({ json: { ok: true } });
    }

    if (key === "DELETE /rooms/canvas-alice/versions/ver-1") {
      roomDetail.versions = [];

      return route.fulfill({ json: { ok: true } });
    }

    if (key === "GET /recycle-bin")
      return route.fulfill({
        json: {
          items: recycleItems,
          total: recycleItems.length,
          page: 1,
          pageSize: 20,
        },
      });
    if (key === "POST /recycle-bin/batch") {
      const count = recycleItems.length;

      recycleItems = [];

      return route.fulfill({
        json: { action: "restore", succeeded: count, failed: [] },
      });
    }

    if (key === "POST /maintenance/cleanup") {
      const report: AdminCleanupReport = {
        ranAt: NOW,
        expiredSessions: 2,
        expiredRateLimits: 1,
        expiredCanvasSessions: 3,
        purgedRecycleEntries: 1,
        orphanSnapshotsDeleted: 4,
        roomOrphansDeleted: 0,
        warnings: [],
      };

      return route.fulfill({ json: { report } });
    }

    return route.fulfill({
      json: { items: [], total: 0, page: 1, pageSize: 20 },
    });
  });

  return { calls };
}

test.describe("普通用户拦截", () => {
  test.use({ accountRole: "user" });

  test("非管理员直接访问 /admin 与预览页时被拦截并可返回画布空间", async ({
    page,
    workspace: _workspace,
  }) => {
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "无权访问管理后台" }),
    ).toBeVisible();
    await page.goto("/admin/canvases/canvas-alice/preview");
    await expect(
      page.getByRole("heading", { name: "无权访问画布预览" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "返回画布空间" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test("管理员可从账号菜单进入 /admin，完成用户编辑、画布只读预览与复制、房间内联管理、回收站恢复与存储清理", async ({
  page,
  workspace: _workspace,
}, testInfo) => {
  const admin = await installAdminMock(page);

  await page.setViewportSize({ width: 1280, height: 860 });
  await page.getByRole("button", { name: "账号菜单", exact: true }).click();
  await page
    .getByRole("menu", { name: "账号菜单", exact: true })
    .getByRole("menuitem", { name: "管理后台", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(
    page.getByRole("heading", { name: "概览", level: 1 }),
  ).toBeVisible();
  const overviewScreenshot = testInfo.outputPath("admin-overview-1280.png");

  await page.screenshot({ path: overviewScreenshot });
  await testInfo.attach("管理后台概览", {
    path: overviewScreenshot,
    contentType: "image/png",
  });

  const nav = page.getByRole("navigation", { name: "管理后台导航" });

  await nav.getByRole("link", { name: "用户", exact: true }).click();
  await page.getByRole("link", { name: "爱丽丝", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users\/user-alice$/);
  await page.getByLabel("昵称").fill("爱丽丝-已改名");
  await page.getByRole("button", { name: "保存修改", exact: true }).click();
  await expect(page.getByText("已保存用户资料。")).toBeVisible();

  await nav.getByRole("link", { name: "画布", exact: true }).click();
  await page.getByRole("link", { name: "系统拓扑图", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/canvases\/canvas-alice$/);
  await page.getByRole("link", { name: "只读预览画布", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/canvases\/canvas-alice\/preview$/);
  await expect(page.locator(".excalidraw")).toBeVisible();
  await page.getByRole("button", { name: "复制到我的工作区" }).click();
  const copyDialog = page.getByRole("dialog", { name: "复制画布" });

  await expect(copyDialog).toBeVisible();
  await copyDialog.getByLabel("新画布名称（可选）").fill("管理复制测试");
  await copyDialog.getByRole("button", { name: "复制", exact: true }).click();
  await expect(copyDialog.getByText("已复制为“管理复制测试”。")).toBeVisible();
  await expect(
    copyDialog.getByRole("link", { name: "立即打开" }),
  ).toBeVisible();
  await copyDialog
    .getByRole("button", { name: "关闭", exact: true })
    .last()
    .click();

  await page.getByRole("link", { name: "返回画布详情", exact: true }).click();
  await nav.getByRole("link", { name: "协作房间", exact: true }).click();
  await page.getByRole("link", { name: "系统拓扑图", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/rooms\/canvas-alice$/);
  await page.getByRole("button", { name: "移除", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "移除", exact: true })
    .click();
  await expect(page.getByText("该房间还没有协作成员。")).toBeVisible();
  await page.getByRole("button", { name: "吊销", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "吊销", exact: true })
    .click();
  await expect(page.getByText("该房间没有分享链接。")).toBeVisible();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "删除版本", exact: true })
    .click();
  await expect(page.getByText("该房间没有固定版本。")).toBeVisible();

  await nav.getByRole("link", { name: "全站回收站", exact: true }).click();
  await page.getByLabel("选择画布 旧草稿图").check();
  await page.getByRole("button", { name: "恢复所选（1）" }).click();
  await expect(page.getByText("没有符合条件的回收站条目。")).toBeVisible();

  await nav.getByRole("link", { name: "存储与清理", exact: true }).click();
  await page.getByRole("button", { name: "立即执行存储清理" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "立即清理", exact: true })
    .click();
  await expect(page.getByText("清理已完成。")).toBeVisible();
  expect(admin.calls).toContain("POST /maintenance/cleanup");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "打开管理导航", exact: true }).click();
  await expect(nav).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "收起管理导航", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "打开管理导航", exact: true }),
  ).toBeFocused();
});
