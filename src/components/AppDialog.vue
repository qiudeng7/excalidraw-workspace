<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from "vue";
import type { DialogOptions } from "~/lib/dialogs";

const props = defineProps<{
  request: DialogOptions & { input?: { label: string; initialValue: string } };
}>();
const emit = defineEmits<{ complete: [value: string | boolean | null] }>();
const dialog = ref<HTMLDialogElement>();
const input = ref<HTMLInputElement>();
const cancel = ref<HTMLButtonElement>();
const value = ref(props.request.input?.initialValue ?? "");
const id = useId();
let completed = false;

function finish(result: string | boolean | null) {
  if (completed) return;
  completed = true;
  dialog.value?.close();
  emit("complete", result);
}

function submit() {
  if (props.request.input) {
    const name = value.value.trim();

    if (!name) {
      input.value?.focus();

      return;
    }

    finish(name);
  } else finish(true);
}

function trapTab(event: KeyboardEvent) {
  if (event.key !== "Tab") return;
  const elements = [
    ...(dialog.value?.querySelectorAll<HTMLElement>(
      "input,button:not(:disabled)",
    ) ?? []),
  ];
  const first = elements[0];
  const last = elements.at(-1);

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
}

onMounted(() => {
  dialog.value?.showModal();
  if (input.value) {
    input.value.focus();
    input.value.select();
  } else cancel.value?.focus();
});
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog
    ref="dialog"
    class="app-dialog"
    aria-modal="true"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="request.message ? `${id}-message` : undefined"
    @cancel.prevent="finish(null)"
    @keydown.stop="trapTab"
    @click.self="finish(null)"
  >
    <form
      class="app-dialog-card"
      :class="{ 'app-dialog-card--form': request.input }"
      @submit.prevent="submit"
      @click.stop
    >
      <div class="app-dialog-heading">
        <h2 :id="`${id}-title`">{{ request.title }}</h2>
        <button
          type="button"
          class="app-dialog-close"
          aria-label="关闭对话框"
          @click="finish(null)"
        >
          <svg
            viewBox="0 0 20 20"
            width="18"
            height="18"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="m5 5 10 10M15 5 5 15"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>
      <p v-if="request.message" :id="`${id}-message`">{{ request.message }}</p>
      <label v-if="request.input" class="app-dialog-field"
        >{{ request.input.label
        }}<input
          ref="input"
          v-model="value"
          required
          maxlength="100"
          autocomplete="off"
      /></label>
      <div class="app-dialog-actions">
        <button
          ref="cancel"
          type="button"
          class="app-dialog-cancel"
          @click="finish(null)"
        >
          取消</button
        ><button
          type="submit"
          class="app-dialog-confirm"
          :class="{ 'app-dialog-danger': request.danger }"
          :disabled="!!request.input && !value.trim()"
        >
          {{ request.confirmLabel ?? "确定" }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.app-dialog {
  box-sizing: border-box;
  position: fixed;
  inset: 0;
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  padding: 24px;
  margin: 0;
  border: 0;
  background: transparent;
  color: var(--app-text);
  overflow: auto;
  font-family:
    Inter,
    -apple-system,
    BlinkMacSystemFont,
    "Segoe UI",
    sans-serif;
}
.app-dialog[open] {
  display: grid;
  place-items: center;
}
.app-dialog::backdrop {
  background: var(--app-backdrop);
  backdrop-filter: blur(2px);
  animation: ui-fade-in var(--duration-normal) var(--ease-out);
}
.app-dialog-card {
  box-sizing: border-box;
  width: min(100%, 400px);
  padding: 24px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-xl);
  background: var(--app-surface);
  box-shadow: var(--shadow-lg);
  animation: ui-fade-in var(--duration-moderate) var(--ease-out);
}
.app-dialog-card--form {
  width: min(100%, 520px);
}
.app-dialog-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
}
.app-dialog h2 {
  margin: 0;
  font-size: 17px;
  line-height: 1.5;
  font-weight: 600;
}
.app-dialog p {
  margin: 0 0 20px;
  font-size: 13px;
  line-height: 1.8;
  color: var(--app-muted);
  overflow-wrap: anywhere;
}
.app-dialog-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
  color: var(--app-muted);
}
.app-dialog input {
  box-sizing: border-box;
  width: 100%;
  padding: 11px 12px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-md);
  font: inherit;
  font-size: 14px;
  color: var(--app-text);
  background: var(--app-surface);
  box-shadow: var(--shadow-xs);
  transition:
    border-color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out);
}
.app-dialog input:focus {
  border-color: var(--app-focus);
  outline: none;
  box-shadow: 0 0 0 3px var(--app-focus-ring);
}
.app-dialog button {
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  border-radius: var(--radius-md);
  padding: 9px 15px;
  line-height: 1.4;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out),
    opacity var(--duration-fast) var(--ease-out),
    transform var(--duration-instant) var(--ease-out);
}
.app-dialog button:not(:disabled):active {
  transform: scale(0.97);
}
.app-dialog button:focus-visible {
  outline: 2px solid var(--app-focus);
  outline-offset: 3px;
}
.app-dialog-close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0 !important;
  border: 0;
  background: transparent;
  color: var(--app-subtle);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
.app-dialog-close:hover {
  background: var(--app-hover);
  color: var(--app-text);
}
.app-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 26px;
}
.app-dialog-cancel {
  border: 1px solid var(--app-border);
  background: var(--app-surface);
  color: var(--app-muted);
  box-shadow: var(--shadow-xs);
}
.app-dialog-cancel:hover {
  background: var(--app-hover);
}
.app-dialog-confirm {
  border: 1px solid var(--app-accent);
  background: var(--app-accent);
  color: var(--app-on-accent);
  box-shadow: var(--shadow-xs);
}
.app-dialog-confirm:hover {
  background: var(--app-accent-hover);
}
.app-dialog-danger {
  border-color: var(--app-danger-solid);
  background: var(--app-danger-solid);
}
.app-dialog-danger:hover {
  background: var(--app-danger-hover);
}
.app-dialog button:disabled {
  opacity: 0.45;
  cursor: default;
}
@media (max-width: 480px) {
  .app-dialog {
    padding: 18px;
  }
  .app-dialog-card {
    padding: 21px;
  }
  .app-dialog button {
    min-height: 40px;
  }
}
</style>
