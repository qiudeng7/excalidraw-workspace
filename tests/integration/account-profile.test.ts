// 保护个人账户昵称修改接口（PATCH /api/account/profile）与方法约束（405）。
// 使用真实 H3 路由、真实 SQLite 迁移库与会话鉴权；未覆盖浏览器表单交互与并发协作名片刷新。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { nodeStorage } from "./support/storage";
import { handleApi } from "./support/api";

async function fixture() {
  const directory = await mkdtemp(resolve(tmpdir(), "account-profile-"));
  const storage = await nodeStorage(directory);
  const request = async (
    path: string,
    method = "GET",
    data?: unknown,
    cookie?: string,
    owner?: string,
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
          ...(owner ? { "X-Account-Owner": owner } : {}),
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

  return {
    storage,
    request,
    async close() {
      storage.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

const password = "Profile-password-2026!";

test("未登录修改昵称返回 401，不支持的请求方法返回 405", async () => {
  const f = await fixture();

  try {
    const unauth = await f.request("/account/profile", "PATCH", {
      name: "新昵称",
    });

    assert.equal(unauth.status, 401);
    const account = await f.request("/setup", "POST", {
      email: "admin@example.test",
      password,
      name: "初始昵称",
    });
    const wrongMethod = await f.request(
      "/account/profile",
      "POST",
      { name: "新昵称" },
      account.cookie,
    );

    assert.equal(wrongMethod.status, 405);
  } finally {
    await f.close();
  }
});

test("已登录用户可修改昵称并持久化，会裁剪首尾空白并校验长度与账户归属", async () => {
  const f = await fixture();

  try {
    const account = await f.request("/setup", "POST", {
      email: "admin@example.test",
      password,
      name: "初始昵称",
    });
    const userId = account.body.user.id as string;
    const updated = await f.request(
      "/account/profile",
      "PATCH",
      { name: "  新显示昵称  " },
      account.cookie,
      userId,
    );

    assert.equal(updated.status, 200);
    assert.equal(updated.body.user.name, "新显示昵称");
    assert.equal(updated.body.user.id, userId);

    const session = await f.request(
      "/session",
      "GET",
      undefined,
      account.cookie,
    );

    assert.equal(session.status, 200);
    assert.equal(session.body.user.name, "新显示昵称");

    const blank = await f.request(
      "/account/profile",
      "PATCH",
      { name: "   " },
      account.cookie,
      userId,
    );

    assert.equal(blank.status, 400);
    assert.equal(blank.body.error.code, "INVALID_NAME");

    const tooLong = await f.request(
      "/account/profile",
      "PATCH",
      { name: "a".repeat(101) },
      account.cookie,
      userId,
    );

    assert.equal(tooLong.status, 400);
    assert.equal(tooLong.body.error.code, "INVALID_NAME");

    const mismatched = await f.request(
      "/account/profile",
      "PATCH",
      { name: "其他名字" },
      account.cookie,
      "other-user-id",
    );

    assert.equal(mismatched.status, 401);
    assert.equal(mismatched.body.error.code, "SESSION_CHANGED");
  } finally {
    await f.close();
  }
});
