<script setup lang="ts">
import { ref } from "vue";
import type { AdminCanvasSessionRecord } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime } from "~/components/admin/format";
import { actionError } from "~/components/admin/resourceActions";
import { adminApi } from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const pageSize = 20;
const sessions = ref<AdminCanvasSessionRecord[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const status = ref<"" | "active" | "expired">("");
const loading = ref(true);
const busy = ref(false);
const error = ref("");
const notice = ref("");

function listParams() {
  return {
    page: page.value,
    pageSize,
    q: query.value.trim(),
    status: status.value,
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    let result = await adminApi.canvasSessions.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.canvasSessions.list(listParams());
    }

    sessions.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value = actionError(cause, "无法读取在线打开会话，请重试");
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
  status.value = "";
  page.value = 1;
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}

async function remove(record: AdminCanvasSessionRecord) {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "删除在线打开会话",
    message: `确定删除画布“${record.canvasName}”的在线打开会话 ${record.clientPrefix}？`,
    confirmLabel: "删除会话",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvasSessions.remove({
      canvasId: record.canvasId,
      clientId: record.clientId,
    });
    notice.value = `已删除在线打开会话 ${record.clientPrefix}。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "删除在线打开会话失败，请重试");
  } finally {
    busy.value = false;
  }
}

async function cleanupExpired() {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "清理过期租约",
    message: "确定清理全部已过期的在线打开会话租约？",
    confirmLabel: "清理过期",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const deleted = await adminApi.canvasSessions.remove({ expiredOnly: true });

    notice.value = `已清理 ${deleted} 个过期在线打开会话。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "清理过期租约失败，请重试");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AdminShell title="在线打开会话" @ready="load">
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <section class="admin-card">
        <div class="admin-card__header">
          <div>
            <h2>筛选与清理</h2>
            <p>在线打开会话是画布内容租约，过期后可以批量清理。</p>
          </div>
          <button
            type="button"
            class="admin-btn danger"
            :disabled="busy"
            @click="cleanupExpired"
          >
            清理过期租约
          </button>
        </div>
        <form class="admin-toolbar" @submit.prevent="applyFilters">
          <label class="admin-field admin-field--grow">
            <span>搜索</span>
            <input
              v-model="query"
              class="admin-input"
              type="search"
              placeholder="按画布名、所有者邮箱或昵称搜索"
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
          <button class="admin-btn" type="button" @click="resetFilters">
            重置
          </button>
        </form>
      </section>
      <section class="admin-card">
        <div v-if="loading" class="admin-empty" role="status">
          正在读取在线打开会话…
        </div>
        <template v-else-if="!error">
          <div v-if="!sessions.length" class="admin-empty">
            没有符合条件的在线打开会话。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">画布</th>
                    <th scope="col">所有者</th>
                    <th scope="col">客户端前缀</th>
                    <th scope="col">到期时间</th>
                    <th scope="col">状态</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="record in sessions"
                    :key="`${record.canvasId}:${record.clientId}`"
                  >
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/canvases/${record.canvasId}`"
                      >
                        {{ record.canvasName }}
                      </NuxtLink>
                    </td>
                    <td>
                      <div class="admin-owner-cell">
                        <NuxtLink
                          class="admin-link"
                          :to="`/admin/users/${record.ownerId}`"
                        >
                          {{ record.ownerName || record.ownerEmail }}
                        </NuxtLink>
                        <span class="admin-subtle">
                          {{ record.ownerEmail }}
                        </span>
                      </div>
                    </td>
                    <td class="admin-mono" :title="record.clientId">
                      {{ record.clientPrefix }}
                    </td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(record.expiresAt) }}
                    </td>
                    <td>
                      <AdminBadge
                        :value="record.expired ? 'expired' : 'active'"
                      />
                    </td>
                    <td class="admin-table__cell-actions">
                      <button
                        type="button"
                        class="admin-btn small danger"
                        :disabled="busy"
                        @click="remove(record)"
                      >
                        删除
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
.admin-owner-cell {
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
