<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{ total: number; page: number; pageSize: number }>(),
  { pageSize: 20 },
);
const emit = defineEmits<{ "update:page": [page: number] }>();

const totalPages = computed(() =>
  Math.max(1, Math.ceil(props.total / Math.max(1, props.pageSize))),
);
const canPrevious = computed(() => props.page > 1);
const canNext = computed(() => props.page < totalPages.value);

function go(page: number) {
  if (page < 1 || page > totalPages.value || page === props.page) return;
  emit("update:page", page);
}
</script>

<template>
  <nav class="admin-pagination" aria-label="分页">
    <span class="admin-pagination__summary">
      共 {{ total }} 条 · 第 {{ page }} / {{ totalPages }} 页
    </span>
    <span class="admin-pagination__buttons">
      <button
        type="button"
        class="admin-btn small"
        :disabled="!canPrevious"
        @click="go(page - 1)"
      >
        上一页
      </button>
      <button
        type="button"
        class="admin-btn small"
        :disabled="!canNext"
        @click="go(page + 1)"
      >
        下一页
      </button>
    </span>
  </nav>
</template>

<style scoped>
.admin-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 2px 0;
}
.admin-pagination__summary {
  color: var(--app-muted);
  font-size: 11px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.admin-pagination__buttons {
  display: inline-flex;
  gap: 8px;
}
</style>
