<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { AdminSessionRecord } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime, shortId } from "~/components/admin/format";
import { adminApi } from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const route = useRoute();
const pageSize = 20;
const sessions = ref<AdminSessionRecord[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const status = ref<"" | "active" | "expired">("");
const selected = ref<string[]>([]);
const loading = ref(true);
const busy = ref(false);
const error = ref("");
const notice = ref("");

const userId = computed(() => {
  const value = route.query.userId;

  if (typeof value === "string") return value;
  if (Array.isArray(value)) return String(value[0] ?? "");

  return "";
});
const allSelected = computed(
  () =>
    sessions.value.length > 0 &&
    sessions.value.every((item) => selected.value.includes(item.tokenHash)),
);

function listParams() {
  return {
    page: page.value,
    pageSize,
    q: query.value.trim(),
    status: status.value,
    userId: userId.value,
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    let result = await adminApi.sessions.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.sessions.list(listParams());
    }

    sessions.value = result.items;
    total.value = result.total;
    selected.value = [];
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "无法读取登录会话，请重试";
  } finally {
    loading.value = false;
  }
}

function applyFilters() {
  page.value = 1;
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}

function toggleAll(event: Event) {
  const checked = (event.target as HTMLInputElement).checked;

  selected.value = checked ? sessions.value.map((item) => item.tokenHash) : [];
}

async function revoke(session: AdminSessionRecord) {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "撤销登录会话",
    message: `确定撤销 ${session.userEmail} 的会话 ${session.tokenPrefix}？该用户需要重新登录。`,
    confirmLabel: "撤销会话",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.sessions.revoke(session.tokenHash);
    notice.value = `已撤销会话 ${session.tokenPrefix}。`;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "撤销会话失败，请重试";
  } finally {
    busy.value = false;
  }
}

async function revokeSelected() {
  if (busy.value || !selected.value.length) return;
  const confirmed = await confirmDialog({
    title: "批量撤销登录会话",
    message: `确定撤销所选的 ${selected.value.length} 个登录会话？对应用户需要重新登录。`,
    confirmLabel: "撤销所选",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const deleted = await adminApi.sessions.batchDelete({
      tokenHashes: selected.value,
    });

    notice.value = `已撤销 ${deleted} 个登录会话。`;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "批量撤销失败，请重试";
  } finally {
    busy.value = false;
  }
}

async function cleanupExpired() {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "清理已过期会话",
    message: "确定清理全部已过期的登录会话？该操作不可撤销。",
    confirmLabel: "清理过期会话",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const deleted = await adminApi.sessions.batchDelete({
      expiredOnly: true,
    });

    notice.value = `已清理 ${deleted} 个已过期登录会话。`;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "清理过期会话失败，请重试";
  } finally {
    busy.value = false;
  }
}

const ready = ref(false);

function onReady() {
  ready.value = true;
  void load();
}

watch(userId, () => {
  page.value = 1;
  if (ready.value) void load();
});
</script>

<template>
  <AdminShell title="登录会话" @ready="onReady">
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <section class="admin-card">
        <div class="admin-card__header">
          <div>
            <h2>筛选与批量操作</h2>
            <p>勾选当前页会话后批量撤销，或一键清理全部已过期会话。</p>
          </div>
          <div class="admin-actions">
            <button
              type="button"
              class="admin-btn"
              :disabled="busy || !selected.length"
              @click="revokeSelected"
            >
              撤销所选（{{ selected.length }}）
            </button>
            <button
              type="button"
              class="admin-btn danger"
              :disabled="busy"
              @click="cleanupExpired"
            >
              一键清理已过期会话
            </button>
          </div>
        </div>
        <form class="admin-toolbar" @submit.prevent="applyFilters">
          <label class="admin-field admin-field--grow">
            <span>搜索</span>
            <input
              v-model="query"
              class="admin-input"
              type="search"
              placeholder="按令牌前缀、邮箱或昵称搜索"
            />
          </label>
          <label class="admin-field">
            <span>状态</span>
            <select v-model="status" class="admin-select">
              <option value="">全部状态</option>
              <option value="active">活跃</option>
              <option value="expired">已过期</option>
            </select>
          </label>
          <button class="admin-btn primary" type="submit">搜索</button>
        </form>
        <p v-if="userId" class="admin-notice">
          仅显示用户
          <NuxtLink class="admin-link" :to="`/admin/users/${userId}`">
            {{ userId }}
          </NuxtLink>
          <NuxtLink class="admin-link" to="/admin/sessions">
            查看全部会话
          </NuxtLink>
        </p>
      </section>
      <section class="admin-card">
        <div v-if="loading" class="admin-empty" role="status">
          正在读取登录会话…
        </div>
        <template v-else-if="!error">
          <div v-if="!sessions.length" class="admin-empty">
            没有符合条件的登录会话。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col" class="admin-table__checkbox">
                      <input
                        type="checkbox"
                        class="admin-checkbox"
                        aria-label="选择当前页全部会话"
                        :checked="allSelected"
                        @change="toggleAll"
                      />
                    </th>
                    <th scope="col">令牌前缀</th>
                    <th scope="col">用户</th>
                    <th scope="col">角色</th>
                    <th scope="col">到期时间</th>
                    <th scope="col">状态</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="session in sessions" :key="session.tokenHash">
                    <td class="admin-table__checkbox">
                      <input
                        v-model="selected"
                        type="checkbox"
                        class="admin-checkbox"
                        :aria-label="`选择会话 ${session.tokenPrefix}`"
                        :value="session.tokenHash"
                      />
                    </td>
                    <td class="admin-mono" :title="session.tokenHash">
                      {{ session.tokenPrefix || shortId(session.tokenHash) }}
                    </td>
                    <td>
                      <div class="admin-session-user">
                        <NuxtLink
                          class="admin-link"
                          :to="`/admin/users/${session.userId}`"
                        >
                          {{ session.userName || session.userEmail }}
                        </NuxtLink>
                        <span class="admin-subtle">
                          {{ session.userEmail }}
                        </span>
                      </div>
                    </td>
                    <td><AdminBadge :value="session.userRole" /></td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(session.expiresAt) }}
                    </td>
                    <td>
                      <AdminBadge
                        :value="session.expired ? 'expired' : 'active'"
                      />
                    </td>
                    <td class="admin-table__cell-actions">
                      <button
                        type="button"
                        class="admin-btn small"
                        :disabled="busy"
                        @click="revoke(session)"
                      >
                        撤销
                      </button>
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
.admin-session-user {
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
