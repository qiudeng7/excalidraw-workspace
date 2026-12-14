# 管理后台

[返回目录](../../README.md#目录)

独立管理后台位于 `/admin`（仅 `role === "admin"` 可访问），采用类 Django Admin 的资源分组导航与列表/详情结构，统一管理站点配置及全部站点级业务资源。工作空间侧栏中点击用户卡片打开账号菜单，管理员可见「管理后台」入口。

## 路由与模块结构

按「用户交互结构 → 路由结构 → 模块结构 → 测试结构」组织：

| 层级           | 位置                                                                                                                                                                       | 职责                                                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 共享契约       | [shared/admin.ts](../../shared/admin.ts)                                                                                                                                   | 分页结构、概览计数、各资源列表/详情/预览/复制与清理报告类型                                                                                                                           |
| 后端数据层     | [admin-access.ts](../../server/db/admin-access.ts)、[admin-content.ts](../../server/db/admin-content.ts)、[admin-collaboration.ts](../../server/db/admin-collaboration.ts) | 按账户访问、内容目录、协作与全站回收站拆分的查询与写操作                                                                                                                              |
| 后端 API       | [server/api/admin/](../../server/api/admin/)                                                                                                                               | 全部经 `defineApiHandler` 与 `requireAdministrator()` 鉴权，敏感彻底删除要求 `{ confirm: true }`                                                                                      |
| 前端 API       | [src/lib/adminApi.ts](../../src/lib/adminApi.ts)                                                                                                                           | 统一封装全部 `/api/admin/**` 请求                                                                                                                                                     |
| 前端外壳与组件 | [src/components/admin/](../../src/components/admin/)                                                                                                                       | 权限守卫与四组导航外壳（`AdminShell.vue`）、OIDC 身份源（`AdminOidcProviders.vue`）、只读画布预览（`AdminCanvasPreview.client.vue`）、复制到工作区弹窗（`AdminCopyCanvasDialog.vue`） |
| 前端页面       | [src/pages/admin/](../../src/pages/admin/)                                                                                                                                 | 对应四组资源的列表页、详情页与只读预览页                                                                                                                                              |

## 管理范围

- **总览**（`/admin`）：全站用户、工作空间、文件夹、画布、协作房间、活跃会话与回收站待清理计数及快捷入口。
- **账户与访问**：
  - 用户（`/admin/users`、`/admin/users/:id`）：搜索筛选、改昵称与邮箱、重置本地账号密码（自动清空旧会话）、强制下线、删除普通用户（保护管理员自身）。
  - 登录会话（`/admin/sessions`）：按用户与状态筛选，单条或勾选批量撤销，一键清理过期会话。
  - 限流记录（`/admin/rate-limits`）：查看登录/改密限流桶，支持单条解除、清理过期或全部清空。
  - 站点与登录配置（`/admin/settings`）：开放注册开关与动态 OIDC 身份源完整 CRUD。
- **内容与目录**：
  - 工作空间（`/admin/workspaces`、`/admin/workspaces/:id`）、文件夹（`/admin/folders`）、画布（`/admin/canvases`、`/admin/canvases/:id`）：跨用户搜索、状态筛选、重命名、移入回收站、恢复（支持超 30 天管理员恢复）与彻底删除。
  - 画布只读预览与复制（`/admin/canvases/:id/preview`）：以 Excalidraw `viewModeEnabled: true` 只读查看任意用户画布（绝不写回源画布或源房间），并可将完整场景（含图片）复制到管理员自己的指定工作空间。
  - 个人素材库（`/admin/libraries`）：查看版本与对象键，支持清空重置。
- **协作与分享**：
  - 协作房间（`/admin/rooms`、`/admin/rooms/:id`）：列表在 Node 与 Cloudflare Workers 两端统一从 `canvases.syncMode` 分页，Node 读本地 SQLite、Workers 并发向对应 Durable Object 发 `adminInspect`；详情页以内联子表管理协作成员、分享链接、固定版本与图片文件清单，并支持导出房间备份 JSON。
  - 在线打开会话（`/admin/canvas-sessions`）：查看活跃与过期画布租约，支持单条删除或清理过期。
- **回收站与运维**：
  - 全站回收站（`/admin/recycle-bin`）：跨用户聚合软删除工作空间、文件夹与画布，支持勾选批量恢复或彻底删除。
  - 存储与清理（`/admin/maintenance`）：手动触发清理任务（`POST /api/admin/maintenance/cleanup`），清理过期会话/限流/画布租约、过期回收站条目与孤立对象快照，返回分项计数与告警。

## 验证入口

- 单元测试：[admin-room-commands.test.ts](../../tests/unit/admin-room-commands.test.ts)（协作房间 `admin*` 命令鉴权与状态边界）。
- 集成测试：[admin-access.test.ts](../../tests/integration/admin-access.test.ts)、[admin-resources.test.ts](../../tests/integration/admin-resources.test.ts)、[oidc-providers.test.ts](../../tests/integration/oidc-providers.test.ts)。
- 浏览器测试：[admin-console.spec.ts](../../tests/browser/admin-console.spec.ts)、[oidc-provider-icon.spec.ts](../../tests/browser/oidc-provider-icon.spec.ts)。
