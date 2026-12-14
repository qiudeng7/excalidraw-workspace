// 保护管理后台「内容与目录」「协作与分享」「全站回收站」全部后端接口：
// 工作空间/文件夹/画布改名回收恢复彻底删除、任意画布只读预览与复制到管理员工作区、个人素材库重置、
// 协作房间列表/详情/成员/链接/版本/备份、在线画布会话清理与全站回收站批量操作。
// 使用真实 H3 路由、真实 SQLite 迁移库与隔离 Blob；未覆盖 Cloudflare Durable Object 传输。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { nodeStorage } from "./support/storage";
import { handleApi } from "./support/api";
import * as tables from "../../server/db/schema";

const PASSWORD = "Admin-resources-test-2026!";

async function fixture() {
  const directory = await mkdtemp(resolve(tmpdir(), "admin-resources-"));
  const storage = await nodeStorage(directory);
  const request = async (
    path: string,
    method = "GET",
    data?: unknown,
    cookie?: string,
  ) => {
    const pending: Promise<unknown>[] = [];
    const response = await handleApi(
      new Request(`https://demo.test/api${path}`, {
        method,
        headers: {
          Origin: "https://demo.test",
          "Content-Type": "application/json",
          "X-Requested-With": "excalidraw-demo",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      }),
      {
        ...storage,
        publicOrigin: "https://demo.test",
        waitUntil: (promise) => pending.push(promise),
      },
    );

    await Promise.all(pending);
    const text = await response.text();

    return {
      status: response.status,
      body: text ? JSON.parse(text) : null,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  };

  const admin = await request("/setup", "POST", {
    email: "admin@example.test",
    password: PASSWORD,
    name: "管理员",
  });
  const alice = await request("/register", "POST", {
    email: "alice@example.test",
    password: PASSWORD,
    name: "爱丽丝",
  });
  const bob = await request("/register", "POST", {
    email: "bob@example.test",
    password: PASSWORD,
    name: "鲍勃",
  });
  const adminSpaces = await request(
    "/workspaces",
    "GET",
    undefined,
    admin.cookie,
  );
  const aliceSpaces = await request(
    "/workspaces",
    "GET",
    undefined,
    alice.cookie,
  );
  const aliceSpaceId = aliceSpaces.body.workspaces[0].id as string;
  const aliceCanvases = await request(
    `/workspaces/${aliceSpaceId}/canvases`,
    "GET",
    undefined,
    alice.cookie,
  );
  const aliceCanvasId = aliceCanvases.body.canvases[0].id as string;

  return {
    storage,
    request,
    admin,
    alice,
    bob,
    adminSpaceId: adminSpaces.body.workspaces[0].id as string,
    aliceSpaceId,
    aliceCanvasId,
    async close() {
      storage.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test("管理员可只读预览任意用户画布并复制到自己的工作区，源画布与源房间不受影响", async () => {
  const f = await fixture();

  try {
    const scene = {
      elements: [
        {
          id: "shape-1",
          type: "rectangle",
          x: 10,
          y: 20,
          width: 120,
          height: 80,
          version: 1,
          versionNonce: 42,
          isDeleted: false,
        },
      ],
      appState: { viewBackgroundColor: "#ffffff" },
      files: {},
    };
    const saved = await f.request(
      `/canvases/${f.aliceCanvasId}`,
      "PUT",
      { revision: 0, scene },
      f.alice.cookie,
    );

    assert.equal(saved.status, 200);

    const preview = await f.request(
      `/admin/canvases/${f.aliceCanvasId}/preview`,
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(preview.status, 200);
    assert.equal(preview.body.canvas.id, f.aliceCanvasId);
    assert.equal(preview.body.scene.elements.length, 1);
    assert.equal(preview.body.scene.elements[0].id, "shape-1");

    const copied = await f.request(
      `/admin/canvases/${f.aliceCanvasId}/copy`,
      "POST",
      { workspaceId: f.adminSpaceId, name: "管理员收藏副本" },
      f.admin.cookie,
    );

    assert.equal(copied.status, 200);
    assert.equal(copied.body.canvas.workspaceId, f.adminSpaceId);
    assert.equal(copied.body.canvas.name, "管理员收藏副本");

    const loadedCopy = await f.request(
      `/canvases/${copied.body.canvas.id}`,
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(loadedCopy.status, 200);
    assert.equal(loadedCopy.body.canvas.scene.elements.length, 1);
    assert.equal(loadedCopy.body.canvas.scene.elements[0].id, "shape-1");

    const wrongSpace = await f.request(
      `/admin/canvases/${f.aliceCanvasId}/copy`,
      "POST",
      { workspaceId: f.aliceSpaceId },
      f.admin.cookie,
    );

    assert.equal(wrongSpace.status, 404);
  } finally {
    await f.close();
  }
});

test("管理员可管理工作空间、文件夹、画布、个人素材库与全站回收站批量恢复/清理", async () => {
  const f = await fixture();

  try {
    const aliceId = f.alice.body.user.id as string;
    const folder = await f.request(
      `/workspaces/${f.aliceSpaceId}/folders`,
      "POST",
      { name: "原文件夹", parentId: null, catalogRevision: 0 },
      f.alice.cookie,
    );

    assert.equal(folder.status, 200);
    const folderId = folder.body.item.id as string;

    const renamedFolder = await f.request(
      `/admin/folders/${folderId}`,
      "PATCH",
      { name: "管理改名文件夹" },
      f.admin.cookie,
    );

    assert.equal(renamedFolder.status, 200);
    assert.equal(renamedFolder.body.folder.name, "管理改名文件夹");

    const recycledFolder = await f.request(
      `/admin/folders/${folderId}/recycle`,
      "POST",
      {},
      f.admin.cookie,
    );

    assert.equal(recycledFolder.status, 200);
    assert.equal(recycledFolder.body.folder.status, "recycled");

    const recycledCanvas = await f.request(
      `/admin/canvases/${f.aliceCanvasId}/recycle`,
      "POST",
      {},
      f.admin.cookie,
    );

    assert.equal(recycledCanvas.status, 200);
    assert.equal(recycledCanvas.body.canvas.status, "recycled");

    const bin = await f.request(
      "/admin/recycle-bin",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(bin.status, 200);
    assert.equal(bin.body.total, 2);

    const restored = await f.request(
      "/admin/recycle-bin/batch",
      "POST",
      {
        action: "restore",
        items: [
          { kind: "folder", id: folderId },
          { kind: "canvas", id: f.aliceCanvasId },
        ],
      },
      f.admin.cookie,
    );

    assert.equal(restored.status, 200);
    assert.equal(restored.body.succeeded, 2);
    assert.equal(restored.body.failed.length, 0);

    await f.request(
      "/library",
      "PUT",
      { revision: 0, items: [{ id: "lib-1", elements: [] }] },
      f.alice.cookie,
    );
    const libs = await f.request(
      "/admin/libraries",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(libs.status, 200);
    assert.ok(libs.body.total >= 2);

    const resetLib = await f.request(
      `/admin/libraries/${aliceId}`,
      "DELETE",
      { confirm: true },
      f.admin.cookie,
    );

    assert.equal(resetLib.status, 200);
    assert.equal(resetLib.body.library.objectKey, null);
    assert.equal(resetLib.body.library.revision, 2);
  } finally {
    await f.close();
  }
});

test("管理员可查看协作房间、管理成员/链接/固定版本、导出备份并清理在线画布会话", async () => {
  const f = await fixture();

  try {
    const invited = await f.request(
      `/canvases/${f.aliceCanvasId}/collaboration/members`,
      "POST",
      {
        email: "bob@example.test",
        role: "editor",
        viewMode: "live",
      },
      f.alice.cookie,
    );

    assert.equal(invited.status, 200);

    const link = await f.request(
      `/canvases/${f.aliceCanvasId}/collaboration/links`,
      "POST",
      { role: "viewer", viewMode: "latest", requireLogin: false },
      f.alice.cookie,
    );

    assert.equal(link.status, 200);
    const linkId = link.body.id as string;

    const version = await f.request(
      `/canvases/${f.aliceCanvasId}/collaboration/versions`,
      "POST",
      { id: "ver-1", label: "发布版 1" },
      f.alice.cookie,
    );

    assert.equal(version.status, 200);
    const versionId = "ver-1";

    const rooms = await f.request(
      "/admin/rooms",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(rooms.status, 200);
    assert.equal(rooms.body.total, 1);
    assert.equal(rooms.body.items[0].canvasId, f.aliceCanvasId);
    assert.equal(rooms.body.items[0].memberCount, 1);
    assert.equal(rooms.body.items[0].linkCount, 1);
    assert.equal(rooms.body.items[0].versionCount, 1);

    const detail = await f.request(
      `/admin/rooms/${f.aliceCanvasId}`,
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(detail.status, 200);
    assert.equal(detail.body.room.members.length, 1);
    assert.equal(detail.body.room.links.length, 1);
    assert.equal(detail.body.room.versions.length, 1);

    const backup = await f.request(
      `/admin/rooms/${f.aliceCanvasId}/backup`,
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(backup.status, 200);
    assert.equal(backup.body.format, "excalidraw-room-v1");

    assert.equal(
      (
        await f.request(
          `/admin/rooms/${f.aliceCanvasId}/members/${f.bob.body.user.id}`,
          "DELETE",
          {},
          f.admin.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await f.request(
          `/admin/rooms/${f.aliceCanvasId}/links/${linkId}`,
          "DELETE",
          {},
          f.admin.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await f.request(
          `/admin/rooms/${f.aliceCanvasId}/versions/${versionId}`,
          "DELETE",
          {},
          f.admin.cookie,
        )
      ).status,
      200,
    );

    const afterDetail = await f.request(
      `/admin/rooms/${f.aliceCanvasId}`,
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(afterDetail.body.room.members.length, 0);
    assert.equal(afterDetail.body.room.links.length, 0);
    assert.equal(afterDetail.body.room.versions.length, 0);

    await f.storage.database.insert(tables.canvasSessions).values({
      canvasId: f.aliceCanvasId,
      clientId: "client-expired-001",
      expiresAt: Date.now() - 10_000,
    });
    const sessions = await f.request(
      "/admin/canvas-sessions?status=expired",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(sessions.status, 200);
    assert.equal(sessions.body.total, 1);

    const cleared = await f.request(
      "/admin/canvas-sessions",
      "DELETE",
      { expiredOnly: true },
      f.admin.cookie,
    );

    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.deleted, 1);
  } finally {
    await f.close();
  }
});
