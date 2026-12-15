<script setup lang="ts">
import { computed, ref } from "vue";
import type { AdminCopyCanvasResult } from "#shared/admin";
import type { Workspace } from "#shared/contracts";
import QuietIcon from "~/components/QuietIcon.vue";
import { adminApi } from "~/lib/adminApi";
import { workspaceApi } from "~/lib/workspaceApi";
import "~/components/admin/admin.css";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{ canvasId: string; canvasName: string; label?: string }>(),
  { label: "复制到我的工作区" },
);
const emit = defineEmits<{ copied: [result: AdminCopyCanvasResult] }>();
const dialog = ref<HTMLDialogElement>();
const workspaces = ref<Workspace[]>([]);
const workspaceId = ref("");
const name = ref("");
const loading = ref(false);
const busy = ref(false);
const error = ref("");
const result = ref<AdminCopyCanvasResult | null>(null);
let returnFocus: HTMLElement | null = null;

const openUrl = computed(() =>
  result.value
    ? `/?workspace=${encodeURIComponent(result.value.canvas.workspaceId)}&canvas=${encodeURIComponent(result.value.canvas.id)}`
    : "",
);

function resetResult() {
  result.value = null;
  name.value = "";
  error.value = "";
}

async function openDialog() {
  returnFocus = document.activeElement as HTMLElement | null;
  resetResult();
  dialog.value?.showModal();
  loading.value = true;
  try {
    workspaces.value = await workspaceApi.listWorkspaces();
    workspaceId.value = workspaces.value[0]?.id ?? "";
    if (!workspaceId.value)
      error.value = "你还没有可用工作空间，请先返回画布空间创建一个。";
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "无法读取你的工作空间，请重试";
  } finally {
    loading.value = false;
  }
}

function closeDialog() {
  dialog.value?.close();
  if (returnFocus?.isConnected) returnFocus.focus();
}

async function submit() {
  if (busy.value || !workspaceId.value || result.value) return;
  busy.value = true;
  error.value = "";
  try {
    const copied = await adminApi.canvases.copy(props.canvasId, {
      workspaceId: workspaceId.value,
      name: name.value.trim() || undefined,
    });

    result.value = copied;
    emit("copied", copied);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "复制失败，请重试";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <span class="admin-copy-canvas">
    <button
      v-bind="$attrs"
      type="button"
      class="admin-btn small"
      @click="openDialog"
    >
      {{ label }}
    </button>
    <Teleport to="body">
      <dialog
        ref="dialog"
        class="admin-copy-dialog"
        aria-modal="true"
        aria-label="复制画布"
        @cancel.prevent="closeDialog"
        @click.self="closeDialog"
      >
        <form
          class="admin-copy-dialog__card"
          @submit.prevent="submit"
          @click.stop
        >
          <header class="admin-copy-dialog__heading">
            <h2>复制画布到我的工作区</h2>
            <button type="button" aria-label="关闭" @click="closeDialog">
              <QuietIcon name="close" :size="18" />
            </button>
          </header>
          <div class="admin-copy-dialog__body">
            <p class="admin-copy-dialog__target">
              源画布：<strong>{{ canvasName }}</strong>
            </p>
            <template v-if="result">
              <p class="admin-success" role="status">
                已复制为“{{ result.canvas.name }}”。
              </p>
              <a class="admin-btn primary" :href="openUrl">立即打开</a>
            </template>
            <template v-else>
              <p v-if="loading" class="admin-muted" role="status">
                正在读取你的工作空间…
              </p>
              <template v-else>
                <label class="admin-field">
                  <span>目标工作空间</span>
                  <select
                    v-model="workspaceId"
                    class="admin-select"
                    required
                    :disabled="!workspaces.length"
                  >
                    <option
                      v-for="workspace in workspaces"
                      :key="workspace.id"
                      :value="workspace.id"
                    >
                      {{ workspace.name }}
                    </option>
                  </select>
                </label>
                <label class="admin-field">
                  <span>新画布名称（可选）</span>
                  <input
                    v-model="name"
                    class="admin-input"
                    maxlength="100"
                    :placeholder="`留空则使用“${canvasName}”`"
                  />
                </label>
              </template>
              <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
            </template>
          </div>
          <footer class="admin-copy-dialog__footer">
            <button type="button" class="admin-btn" @click="closeDialog">
              {{ result ? "关闭" : "取消" }}
            </button>
            <button
              v-if="!result"
              class="admin-btn primary"
              :disabled="busy || loading || !workspaceId"
            >
              {{ busy ? "复制中…" : "复制" }}
            </button>
          </footer>
        </form>
      </dialog>
    </Teleport>
  </span>
</template>

<style scoped>
.admin-copy-canvas {
  display: inline-flex;
}
.admin-copy-dialog {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  box-sizing: border-box;
  margin: 0;
  padding: 24px;
  border: 0;
  background: transparent;
  color: var(--app-text);
  font: inherit;
}
.admin-copy-dialog[open] {
  display: grid;
  place-items: center;
}
.admin-copy-dialog::backdrop {
  background: var(--app-backdrop);
  backdrop-filter: blur(3px);
  animation: ui-fade-in var(--duration-normal) var(--ease-out);
}
.admin-copy-dialog__card {
  display: flex;
  flex-direction: column;
  width: min(440px, 100%);
  max-height: min(640px, calc(100dvh - 48px));
  overflow: hidden;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-xl);
  background: var(--app-surface);
  box-shadow: var(--shadow-lg);
  font-size: 13px;
  animation: ui-scale-in var(--duration-moderate) var(--ease-out);
}
.admin-copy-dialog__heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--app-border);
}
.admin-copy-dialog__heading h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.admin-copy-dialog__heading button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--app-muted);
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    transform var(--duration-instant) var(--ease-out);
}
.admin-copy-dialog__heading button:active {
  transform: scale(0.97);
}
.admin-copy-dialog__heading button:hover {
  background: var(--app-hover);
}
.admin-copy-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  overflow: auto;
}
.admin-copy-dialog__target {
  margin: 0;
  color: var(--app-muted);
  font-size: 12px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.admin-copy-dialog__target strong {
  color: var(--app-text);
  font-weight: 500;
}
.admin-copy-dialog__footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 20px;
  border-top: 1px solid var(--app-border);
}
@media (max-width: 600px) {
  .admin-copy-dialog {
    padding: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .admin-copy-dialog::backdrop {
    backdrop-filter: none;
  }
}
</style>
