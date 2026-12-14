<script setup lang="ts">
import { ref } from "vue";
import type { AdminUserSummary } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime } from "~/components/admin/format";
import { adminApi } from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const pageSize = 20;
const users = ref<AdminUserSummary[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const role = ref<"" | "admin" | "user">("");
const provider = ref<"" | "local" | "oidc">("");
const loading = ref(true);
const actingId = ref("");
const error = ref("");
const notice = ref("");

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const result = await adminApi.users.list({
      page: page.value,
      pageSize,
      q: query.value.trim(),
      role: role.value,
      provider: provider.value,
    });

    users.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "无法读取用户列表，请重试";
  } finally {
    loading.value = false;
  }
}

function applyFilters() {
  page.value = 1;
  void load();
}

function resetFilters() {
  query.value = "";
  role.value = "";
  provider.value = "";
  page.value = 1;
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}

async function revoke(user: AdminUserSummary) {
  if (actingId.value) return;
  const confirmed = await confirmDialog({
    title: "强制下线",
    message: `确定撤销 ${user.email} 的全部登录会话？该用户需要重新登录。`,
    confirmLabel: "强制下线",
    danger: true,
  });

  if (!confirmed) return;
  actingId.value = user.id;
  error.value = "";
  notice.value = "";
  try {
    const revoked = await adminApi.users.revokeSessions(user.id);

    notice.value = `已撤销 ${user.email} 的 ${revoked} 个登录会话。`;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "强制下线失败，请重试";
  } finally {
    actingId.value = "";
  }
}

async function remove(user: AdminUserSummary) {
  if (actingId.value) return;
  if (user.role === "admin") {
    error.value = "管理员账户受保护，不能在这里删除。";

    return;
  }

  const confirmed = await confirmDialog({
    title: "删除用户",
    message: `确定删除 ${user.email} 及其名下工作空间、画布和素材库？该操作不可撤销。`,
    confirmLabel: "删除用户",
    danger: true,
  });

  if (!confirmed) return;
  actingId.value = user.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.users.remove(user.id);
    notice.value = `已删除用户 ${user.email}。`;
    if (users.value.length === 1 && page.value > 1) page.value -= 1;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "删除用户失败，请重试";
  } finally {
    actingId.value = "";
  }
}
</script>

<template>
  <AdminShell title="用户" @ready="load">
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <section class="admin-card">
        <form class="admin-toolbar" @submit.prevent="applyFilters">
          <label class="admin-field admin-field--grow">
            <span>搜索</span>
            <input
              v-model="query"
              class="admin-input"
              type="search"
              placeholder="按邮箱或昵称搜索"
            />
          </label>
          <label class="admin-field">
            <span>角色</span>
            <select v-model="role" class="admin-select">
              <option value="">全部角色</option>
              <option value="admin">管理员</option>
              <option value="user">普通用户</option>
            </select>
          </label>
          <label class="admin-field">
            <span>登录方式</span>
            <select v-model="provider" class="admin-select">
              <option value="">全部方式</option>
              <option value="local">本地账号</option>
              <option value="oidc">OIDC</option>
            </select>
          </label>
          <button class="admin-btn primary" type="submit">搜索</button>
          <button class="admin-btn" type="button" @click="resetFilters">
            重置
          </button>
        </form>
      </section>
      <section class="admin-card">
        <div v-if="loading" class="admin-empty" role="status">
          正在读取用户…
        </div>
        <template v-else-if="!error">
          <div v-if="!users.length" class="admin-empty">
            没有符合条件的用户。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">用户</th>
                    <th scope="col">角色</th>
                    <th scope="col">登录方式</th>
                    <th scope="col">工作空间</th>
                    <th scope="col">画布</th>
                    <th scope="col">活跃会话</th>
                    <th scope="col">创建时间</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="user in users" :key="user.id">
                    <td>
                      <div class="admin-user-cell">
                        <NuxtLink
                          class="admin-link"
                          :to="`/admin/users/${user.id}`"
                        >
                          {{ user.name || user.email }}
                        </NuxtLink>
                        <span class="admin-subtle">{{ user.email }}</span>
                      </div>
                    </td>
                    <td>
                      <AdminBadge :value="user.role" />
                    </td>
                    <td>
                      <AdminBadge :value="user.provider" />
                    </td>
                    <td>{{ user.workspaceCount }}</td>
                    <td>{{ user.canvasCount }}</td>
                    <td>{{ user.activeSessionCount }}</td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(user.createdAt) }}
                    </td>
                    <td class="admin-table__cell-actions">
                      <div class="admin-actions admin-actions--end">
                        <NuxtLink
                          class="admin-btn small"
                          :to="`/admin/users/${user.id}`"
                        >
                          查看详情
                        </NuxtLink>
                        <button
                          type="button"
                          class="admin-btn small"
                          :disabled="actingId === user.id"
                          @click="revoke(user)"
                        >
                          强制下线
                        </button>
                        <button
                          type="button"
                          class="admin-btn small danger"
                          :disabled="
                            actingId === user.id || user.role === 'admin'
                          "
                          :title="
                            user.role === 'admin'
                              ? '管理员账户受保护，不能删除'
                              : undefined
                          "
                          @click="remove(user)"
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <AdminPagination
              :page="page"
              :page-size="pageSize"
              :total="total"
              @update:page="changePage"
            />
          </template>
        </template>
      </section>
    </div>
  </AdminShell>
</template>

<style scoped>
.admin-user-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 150px;
}
.admin-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
