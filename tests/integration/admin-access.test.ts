// 保护管理后台「账户与访问」「存储与清理」全部后端接口：
// 权限隔离、站点概览、用户列表/详情/改名改邮箱/重置密码/强制下线/删除保护、会话与限流清理、手动存储清理报告。
// 使用真实 H3 路由、真实 SQLite 迁移库与隔离 Blob；未覆盖前端页面与 Cloudflare Workers DO。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { nodeStorage } from "./support/storage";
import { handleApi } from "./support/api";
import * as tables from "../../server/db/schema";

const PASSWORD = "Admin-access-test-2026!";
const NEW_PASSWORD = "Admin-reset-pass-2026!";

async function fixture() {
  const directory = await mkdtemp(resolve(tmpdir(), "admin-access-"));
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
    name: "站点管理员",
  });
  const alice = await request("/register", "POST", {
    email: "alice@example.test",
    password: PASSWORD,
    name: "爱丽丝",
  });

  return {
    storage,
    request,
    admin,
    alice,
    async close() {
      storage.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test("未登录返回 401、普通用户访问所有账户与维护管理接口返回 403", async () => {
  const f = await fixture();

  try {
    const endpoints: [string, string, unknown?][] = [
      ["/admin/overview", "GET"],
      ["/admin/settings", "GET"],
      ["/admin/settings", "PATCH", { registrationEnabled: false }],
      ["/admin/users", "GET"],
      [`/admin/users/${f.alice.body.user.id}`, "GET"],
      [`/admin/users/${f.alice.body.user.id}`, "PATCH", { name: "篡改" }],
      [
        `/admin/users/${f.alice.body.user.id}/password`,
        "PUT",
        { password: NEW_PASSWORD },
      ],
      [`/admin/users/${f.alice.body.user.id}/sessions`, "DELETE", {}],
      [`/admin/users/${f.alice.body.user.id}`, "DELETE", { confirm: true }],
      ["/admin/sessions", "GET"],
      ["/admin/sessions", "DELETE", { expiredOnly: true }],
      ["/admin/rate-limits", "GET"],
      ["/admin/rate-limits", "DELETE", { expiredOnly: true }],
      ["/admin/maintenance/cleanup", "POST", {}],
    ];

    for (const [path, method, data] of endpoints) {
      assert.equal(
        (await f.request(path, method, data)).status,
        401,
        `unauth ${method} ${path}`,
      );
      assert.equal(
        (await f.request(path, method, data, f.alice.cookie)).status,
        403,
        `member ${method} ${path}`,
      );
    }
  } finally {
    await f.close();
  }
});

test("管理员可查看概览、管理用户（改名改邮箱、重置密码并失效会话、禁止删管理员、级联删除普通用户）", async () => {
  const f = await fixture();

  try {
    const adminId = f.admin.body.user.id as string;
    const aliceId = f.alice.body.user.id as string;
    const overview = await f.request(
      "/admin/overview",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(overview.status, 200);
    assert.equal(overview.body.overview.users, 2);
    assert.equal(overview.body.overview.workspaces, 2);
    assert.equal(overview.body.overview.canvases, 2);
    assert.equal(overview.body.overview.activeSessions, 2);

    const list = await f.request(
      "/admin/users?q=爱丽丝&role=user&provider=local",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(list.status, 200);
    assert.equal(list.body.total, 1);
    assert.equal(list.body.items[0].id, aliceId);

    const detail = await f.request(
      `/admin/users/${aliceId}`,
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(detail.status, 200);
    assert.equal(detail.body.user.workspaces.length, 1);
    assert.equal(detail.body.user.recentCanvases.length, 1);
    assert.equal(detail.body.user.sessions.length, 1);

    const updated = await f.request(
      `/admin/users/${aliceId}`,
      "PATCH",
      { name: "新爱丽丝", email: "Alice.New@Example.Test" },
      f.admin.cookie,
    );

    assert.equal(updated.status, 200);
    assert.equal(updated.body.user.name, "新爱丽丝");
    assert.equal(updated.body.user.email, "alice.new@example.test");

    const dupEmail = await f.request(
      `/admin/users/${aliceId}`,
      "PATCH",
      { email: "admin@example.test" },
      f.admin.cookie,
    );

    assert.equal(dupEmail.status, 409);
    assert.equal(dupEmail.body.error.code, "ACCOUNT_EXISTS");

    const reset = await f.request(
      `/admin/users/${aliceId}/password`,
      "PUT",
      { password: NEW_PASSWORD },
      f.admin.cookie,
    );

    assert.equal(reset.status, 200);
    assert.equal(reset.body.updated, true);

    const oldSession = await f.request(
      "/session",
      "GET",
      undefined,
      f.alice.cookie,
    );

    assert.equal(oldSession.body.user, null);

    const relogin = await f.request("/login", "POST", {
      email: "alice.new@example.test",
      password: NEW_PASSWORD,
    });

    assert.equal(relogin.status, 200);

    const revoked = await f.request(
      `/admin/users/${aliceId}/sessions`,
      "DELETE",
      {},
      f.admin.cookie,
    );

    assert.equal(revoked.status, 200);
    assert.equal(revoked.body.revoked, 1);

    const protectAdmin = await f.request(
      `/admin/users/${adminId}`,
      "DELETE",
      { confirm: true },
      f.admin.cookie,
    );

    assert.equal(protectAdmin.status, 403);
    assert.equal(protectAdmin.body.error.code, "ADMIN_PROTECTED");

    const noConfirm = await f.request(
      `/admin/users/${aliceId}`,
      "DELETE",
      {},
      f.admin.cookie,
    );

    assert.equal(noConfirm.status, 400);

    const deleted = await f.request(
      `/admin/users/${aliceId}`,
      "DELETE",
      { confirm: true },
      f.admin.cookie,
    );

    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.deleted, true);

    const afterOverview = await f.request(
      "/admin/overview",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(afterOverview.body.overview.users, 1);
    assert.equal(afterOverview.body.overview.workspaces, 1);
  } finally {
    await f.close();
  }
});

test("管理员可管理登录会话、限流记录并触发存储与清理报告", async () => {
  const f = await fixture();

  try {
    const aliceId = f.alice.body.user.id as string;
    const expiredAt = Date.now() - 60_000;

    await f.storage.database.insert(tables.sessions).values({
      tokenHash: "expired-session-hash-0001",
      userId: aliceId,
      expiresAt: expiredAt,
    });
    await f.storage.database.insert(tables.rateLimits).values([
      {
        key: "login:active-bucket",
        count: 5,
        expiresAt: Date.now() + 600_000,
      },
      {
        key: "login:expired-bucket",
        count: 9,
        expiresAt: expiredAt,
      },
    ]);
    await f.storage.blob.put("snapshots/orphan-old.json", "{}", {
      customMetadata: { createdAt: "2020-01-01T00:00:00.000Z" },
    });

    const sessions = await f.request(
      "/admin/sessions?status=expired",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(sessions.status, 200);
    assert.equal(sessions.body.total, 1);
    assert.equal(sessions.body.items[0].tokenPrefix, "expired-sess");

    const rateLimits = await f.request(
      "/admin/rate-limits?q=login:",
      "GET",
      undefined,
      f.admin.cookie,
    );

    assert.equal(rateLimits.status, 200);
    assert.equal(rateLimits.body.total, 2);

    const clearOne = await f.request(
      "/admin/rate-limits",
      "DELETE",
      { key: "login:active-bucket" },
      f.admin.cookie,
    );

    assert.equal(clearOne.status, 200);
    assert.equal(clearOne.body.deleted, 1);

    const cleanup = await f.request(
      "/admin/maintenance/cleanup",
      "POST",
      {},
      f.admin.cookie,
    );

    assert.equal(cleanup.status, 200);
    assert.equal(cleanup.body.report.expiredSessions, 1);
    assert.ok(cleanup.body.report.expiredRateLimits >= 1);
    assert.equal(cleanup.body.report.warnings.length, 0);
  } finally {
    await f.close();
  }
});
