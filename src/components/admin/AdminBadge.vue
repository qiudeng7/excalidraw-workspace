<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ value: string }>();

const labels: Record<string, string> = {
  active: "正常",
  recycled: "回收中",
  purging: "清理中",
  legacy: "旧版",
  preparing: "准备中",
  collaborative: "协作",
  admin: "管理员",
  user: "普通用户",
  local: "本地账号",
  oidc: "OIDC",
  expired: "已过期",
  deleted: "已删除",
  unavailable: "不可用",
  editor: "编辑者",
  viewer: "查看者",
  live: "实时",
  fixed: "固定快照",
  latest: "最新",
};
const label = computed(() => labels[props.value] ?? props.value);
</script>

<template>
  <span class="admin-badge" :class="`admin-badge--${value}`">{{ label }}</span>
</template>

<style scoped>
.admin-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-sm);
  background: var(--app-hover);
  color: var(--app-muted);
  font-size: 10px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.admin-badge--active,
.admin-badge--collaborative {
  border-color: var(--app-success-border);
  background: var(--app-success-bg);
  color: var(--app-success);
}
.admin-badge--recycled,
.admin-badge--preparing,
.admin-badge--expired {
  border-color: var(--app-warning-border);
  background: var(--app-warning-bg);
  color: var(--app-warning);
}
.admin-badge--purging,
.admin-badge--deleted,
.admin-badge--unavailable {
  border-color: var(--app-danger-border);
  background: var(--app-danger-bg);
  color: var(--app-danger);
}
.admin-badge--admin,
.admin-badge--oidc {
  border-color: var(--app-border-strong);
  color: var(--app-text);
}
</style>
