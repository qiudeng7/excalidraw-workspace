<script setup lang="ts">
import { ref } from "vue";
import type { AdminRateLimitRecord } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime } from "~/components/admin/format";
import { adminApi } from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const pageSize = 20;
const records = ref<AdminRateLimitRecord[]>([]);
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
    let result = await adminApi.rateLimits.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.rateLimits.list(listParams());
    }

    records.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "无法读取限流记录，请重试";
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

async function clearAll() {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "清空全部限流记录",
    message: "确定清空全部限流记录？这会让所有受限的请求重新获得尝试额度。",
    confirmLabel: "全部清空",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const deleted = await adminApi.rateLimits.remove({ all: true });

    notice.value = `已清空 ${deleted} 条限流记录。`;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "清空限流记录失败，请重试";
  } finally {
    busy.value = false;
  }
}

async function cleanupExpired() {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "清理过期限流记录",
    message: "确定清理全部已过期的限流记录？",
    confirmLabel: "清理过期",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const deleted = await adminApi.rateLimits.remove({ expiredOnly: true });

    notice.value = `已清理 ${deleted} 条过期限流记录。`;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "清理限流记录失败，请重试";
  } finally {
    busy.value = false;
  }
}

async function release(record: AdminRateLimitRecord) {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "解除限流",
    message: `确定解除限流键 ${record.key}？该键立即重新获得尝试额度。`,
    confirmLabel: "解除限流",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.rateLimits.remove({ key: record.key });
    notice.value = "已解除该限流记录。";
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "解除限流失败，请重试";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AdminShell title="限流记录" @ready="load">
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <section class="admin-card">
        <div class="admin-card__header">
          <div>
            <h2>筛选与清理</h2>
            <p>清理过期记录会按到期时间删除，全部清空会重置所有限流额度。</p>
          </div>
          <div class="admin-actions">
            <button
              type="button"
              class="admin-btn"
              :disabled="busy"
              @click="cleanupExpired"
            >
              清理过期
            </button>
            <button
              type="button"
              class="admin-btn danger"
              :disabled="busy"
              @click="clearAll"
            >
              全部清空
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
              placeholder="按键搜索"
            />
          </label>
          <label class="admin-field">
            <span>状态</span>
            <select v-model="status" class="admin-select">
              <option value="">全部状态</option>
              <option value="active">生效中</option>
              <option value="expired">已过期</option>
            </select>
          </label>
          <button class="admin-btn primary" type="submit">搜索</button>
        </form>
      </section>
      <section class="admin-card">
        <div v-if="loading" class="admin-empty" role="status">
          正在读取限流记录…
        </div>
        <template v-else-if="!error">
          <div v-if="!records.length" class="admin-empty">
            没有符合条件的限流记录。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">限流键</th>
                    <th scope="col">次数</th>
                    <th scope="col">到期时间</th>
                    <th scope="col">状态</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="record in records" :key="record.key">
                    <td class="admin-mono admin-table__cell-truncate">
                      <span :title="record.key">{{ record.key }}</span>
                    </td>
                    <td>{{ record.count }}</td>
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
                        class="admin-btn small"
                        :disabled="busy"
                        @click="release(record)"
                      >
                        解除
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
.admin-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
