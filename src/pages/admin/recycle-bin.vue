<script setup lang="ts">
import { computed, ref } from "vue";
import type { AdminRecycleBinItem } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime } from "~/components/admin/format";
import { actionError } from "~/components/admin/resourceActions";
import { adminApi } from "~/lib/adminApi";
import type {
  AdminRecycleBinBatchItem,
  AdminRecycleBinBatchResult,
} from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const kindLabels: Record<AdminRecycleBinItem["kind"], string> = {
  workspace: "工作空间",
  folder: "文件夹",
  canvas: "画布",
};
const pageSize = 20;
const items = ref<AdminRecycleBinItem[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const kind = ref<"" | AdminRecycleBinItem["kind"]>("");
const userId = ref("");
const selectedKeys = ref<string[]>([]);
const failures = ref<AdminRecycleBinBatchResult["failed"]>([]);
const loading = ref(true);
const busy = ref(false);
const error = ref("");
const notice = ref("");

const selectedItems = computed(() =>
  items.value.filter((item) => selectedKeys.value.includes(itemKey(item))),
);
const allSelected = computed(
  () =>
    items.value.length > 0 &&
    items.value.every((item) => selectedKeys.value.includes(itemKey(item))),
);

function itemKey(item: AdminRecycleBinItem): string {
  return `${item.kind}:${item.id}`;
}

function kindLabel(value: AdminRecycleBinItem["kind"]): string {
  return kindLabels[value];
}

function listParams() {
  return {
    page: page.value,
    pageSize,
    q: query.value.trim(),
    kind: kind.value,
    userId: userId.value.trim(),
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    let result = await adminApi.recycleBin.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.recycleBin.list(listParams());
    }

    items.value = result.items;
    total.value = result.total;
    selectedKeys.value = [];
  } catch (cause) {
    error.value = actionError(cause, "无法读取回收站列表，请重试");
  } finally {
    loading.value = false;
  }
}

function applyFilters() {
  page.value = 1;
  failures.value = [];
  void load();
}

function resetFilters() {
  query.value = "";
  kind.value = "";
  userId.value = "";
  page.value = 1;
  failures.value = [];
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}

function toggleAll(event: Event) {
  const checked = (event.target as HTMLInputElement).checked;

  selectedKeys.value = checked ? items.value.map((item) => itemKey(item)) : [];
}

async function runBatch(
  action: "restore" | "purge",
  targets: AdminRecycleBinItem[],
) {
  if (busy.value || !targets.length) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  failures.value = [];
  try {
    const payload: AdminRecycleBinBatchItem[] = targets.map((item) => ({
      kind: item.kind,
      id: item.id,
    }));
    const result = await adminApi.recycleBin.batch(action, payload);
    const verb = action === "restore" ? "恢复" : "彻底删除";

    failures.value = result.failed;
    notice.value = result.failed.length
      ? `已${verb} ${result.succeeded} 个条目，${result.failed.length} 个失败。`
      : `已${verb} ${result.succeeded} 个条目。`;
    await load();
  } catch (cause) {
    error.value = actionError(
      cause,
      action === "restore"
        ? "批量恢复失败，请重试"
        : "批量彻底删除失败，请重试",
    );
  } finally {
    busy.value = false;
  }
}

async function restoreOne(item: AdminRecycleBinItem) {
  await runBatch("restore", [item]);
}

async function purgeOne(item: AdminRecycleBinItem) {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "彻底删除回收站条目",
    message: `确定彻底删除${kindLabel(item.kind)}“${item.name}”？该操作不可撤销。`,
    confirmLabel: "彻底删除",
    danger: true,
  });

  if (!confirmed) return;
  await runBatch("purge", [item]);
}

async function batchPurge() {
  if (busy.value || !selectedItems.value.length) return;
  const confirmed = await confirmDialog({
    title: "批量彻底删除回收站条目",
    message: `确定彻底删除所选的 ${selectedItems.value.length} 个条目？该操作不可撤销。`,
    confirmLabel: "彻底删除所选",
    danger: true,
  });

  if (!confirmed) return;
  await runBatch("purge", selectedItems.value);
}
</script>

<template>
  <AdminShell title="全站回收站" @ready="load">
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <div v-if="failures.length" class="admin-warning" role="alert">
        以下条目处理失败：
        <ul class="admin-batch-failures">
          <li
            v-for="failure in failures"
            :key="`${failure.kind}:${failure.id}`"
          >
            {{ kindLabel(failure.kind) }} {{ failure.id }}：{{
              failure.message
            }}
            （{{ failure.code }}）
          </li>
        </ul>
      </div>
      <section class="admin-card">
        <form class="admin-toolbar" @submit.prevent="applyFilters">
          <label class="admin-field admin-field--grow">
            <span>搜索</span>
            <input
              v-model="query"
              class="admin-input"
              type="search"
              placeholder="按名称、所有者邮箱或昵称搜索"
            />
          </label>
          <label class="admin-field">
            <span>类型</span>
            <select v-model="kind" class="admin-select">
              <option value="">全部类型</option>
              <option value="workspace">工作空间</option>
              <option value="folder">文件夹</option>
              <option value="canvas">画布</option>
            </select>
          </label>
          <label class="admin-field">
            <span>用户 ID</span>
            <input
              v-model="userId"
              class="admin-input"
              spellcheck="false"
              placeholder="按所有者筛选"
            />
          </label>
          <button class="admin-btn primary" type="submit">搜索</button>
          <button class="admin-btn" type="button" @click="resetFilters">
            重置
          </button>
        </form>
      </section>
      <section class="admin-card">
        <div class="admin-card__header">
          <div>
            <h2>回收站条目</h2>
            <p>
              回收站条目按删除时间倒序排列；到期后会在存储清理时被彻底清除，也可以在这里手动清理。
            </p>
          </div>
          <div class="admin-actions">
            <button
              type="button"
              class="admin-btn"
              :disabled="busy || !selectedItems.length"
              @click="runBatch('restore', selectedItems)"
            >
              恢复所选（{{ selectedItems.length }}）
            </button>
            <button
              type="button"
              class="admin-btn danger"
              :disabled="busy || !selectedItems.length"
              @click="batchPurge"
            >
              彻底删除所选（{{ selectedItems.length }}）
            </button>
          </div>
        </div>
        <div v-if="loading" class="admin-empty" role="status">
          正在读取回收站…
        </div>
        <template v-else-if="!error">
          <div v-if="!items.length" class="admin-empty">
            没有符合条件的回收站条目。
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
                        aria-label="选择当前页全部回收站条目"
                        :checked="allSelected"
                        @change="toggleAll"
                      />
                    </th>
                    <th scope="col">类型</th>
                    <th scope="col">名称</th>
                    <th scope="col">所有者</th>
                    <th scope="col">所属空间</th>
                    <th scope="col">删除时间</th>
                    <th scope="col">保留到期</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in items" :key="itemKey(item)">
                    <td class="admin-table__checkbox">
                      <input
                        v-model="selectedKeys"
                        type="checkbox"
                        class="admin-checkbox"
                        :aria-label="`选择${kindLabel(item.kind)} ${item.name}`"
                        :value="itemKey(item)"
                      />
                    </td>
                    <td>{{ kindLabel(item.kind) }}</td>
                    <td>
                      <NuxtLink
                        v-if="item.kind === 'workspace'"
                        class="admin-link"
                        :to="`/admin/workspaces/${item.id}`"
                      >
                        {{ item.name }}
                      </NuxtLink>
                      <NuxtLink
                        v-else-if="item.kind === 'canvas'"
                        class="admin-link"
                        :to="`/admin/canvases/${item.id}`"
                      >
                        {{ item.name }}
                      </NuxtLink>
                      <span v-else>{{ item.name }}</span>
                    </td>
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/users/${item.userId}`"
                      >
                        {{ item.ownerName || item.ownerEmail }}
                      </NuxtLink>
                      <span class="admin-subtle">
                        {{ item.ownerEmail }}
                      </span>
                    </td>
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/workspaces/${item.workspaceId}`"
                      >
                        {{ item.workspaceName }}
                      </NuxtLink>
                    </td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(item.deletedAt) }}
                    </td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(item.expiresAt) }}
                      <AdminBadge v-if="item.expired" value="expired" />
                    </td>
                    <td class="admin-table__cell-actions">
                      <div class="admin-actions admin-actions--end">
                        <button
                          type="button"
                          class="admin-btn small"
                          :disabled="busy"
                          @click="restoreOne(item)"
                        >
                          恢复
                        </button>
                        <button
                          type="button"
                          class="admin-btn small danger"
                          :disabled="busy"
                          @click="purgeOne(item)"
                        >
                          彻底删除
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
.admin-batch-failures {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 6px 0 0;
  padding-left: 20px;
}
.admin-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
