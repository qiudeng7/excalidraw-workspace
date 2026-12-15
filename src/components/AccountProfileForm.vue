<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import type { User } from "#shared/contracts";
import { accountApi } from "~/lib/accountApi";

const props = defineProps<{ user: User }>();
const emit = defineEmits<{ updated: [user: User] }>();
const name = ref(props.user.name);
const busy = ref(false);
const error = ref("");
const message = ref("");
const id = useId();
const trimmedName = computed(() => name.value.trim());
const unchanged = computed(() => trimmedName.value === props.user.name.trim());
const canSubmit = computed(
  () => trimmedName.value.length > 0 && !unchanged.value,
);
let active = true;

async function submit() {
  if (busy.value) return;
  error.value = "";
  message.value = "";
  const nextName = trimmedName.value;

  if (!nextName) {
    error.value = "昵称不能为空";

    return;
  }

  if (nextName.length > 100) {
    error.value = "昵称需为 1–100 个字符";

    return;
  }

  if (nextName === props.user.name) {
    error.value = "昵称没有变化";

    return;
  }

  busy.value = true;
  try {
    const updated = await accountApi.updateProfile(props.user.id, nextName);

    if (!active) return;
    name.value = updated.name;
    message.value = "昵称已更新";
    emit("updated", updated);
  } catch (cause) {
    if (active)
      error.value = cause instanceof Error ? cause.message : "修改失败，请重试";
  } finally {
    if (active) busy.value = false;
  }
}

watch(
  () => props.user.name,
  (value) => {
    name.value = value;
  },
);

onBeforeUnmount(() => {
  active = false;
});
</script>

<template>
  <form class="profile-form" @submit.prevent="submit">
    <h4>修改昵称</h4>
    <p class="profile-description">
      昵称会显示在侧边栏账号卡片、协作和共享画布中。
    </p>
    <dl class="profile-current">
      <div>
        <dt>当前昵称</dt>
        <dd>{{ user.name || user.email }}</dd>
      </div>
      <div>
        <dt>邮箱</dt>
        <dd>{{ user.email }}</dd>
      </div>
    </dl>
    <label :for="`${id}-name`">昵称</label>
    <input
      :id="`${id}-name`"
      v-model="name"
      type="text"
      autocomplete="nickname"
      required
      maxlength="100"
      :disabled="busy"
    />
    <p class="profile-hint">1–100 个字符，前后空格会被忽略。</p>
    <p v-if="error" class="profile-error" role="alert">{{ error }}</p>
    <p v-if="message" class="profile-success" role="status">{{ message }}</p>
    <button type="submit" :disabled="busy || !canSubmit">
      {{ busy ? "正在保存…" : "保存昵称" }}
    </button>
  </form>
</template>

<style scoped>
.profile-form {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  max-width: 360px;
}
h4 {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 600;
}
.profile-description {
  margin: 0 0 18px;
  color: var(--app-muted);
  font-size: 11px;
  line-height: 1.8;
}
.profile-current {
  box-sizing: border-box;
  display: grid;
  gap: 6px;
  width: 100%;
  margin: 0 0 20px;
  padding: 12px 14px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-md);
  background: var(--app-bg);
}
.profile-current > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.profile-current dt {
  flex: none;
  color: var(--app-muted);
  font-size: 11px;
}
.profile-current dd {
  min-width: 0;
  margin: 0;
  font-size: 12px;
  text-align: right;
  overflow-wrap: anywhere;
}
label {
  margin-bottom: 7px;
  font-size: 12px;
}
input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  margin-bottom: 10px;
  padding: 10px 12px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-md);
  background: var(--app-surface);
  color: var(--app-text);
  font: inherit;
  font-size: 13px;
  box-shadow: var(--shadow-xs);
  transition:
    border-color var(--duration-fast) var(--ease-out),
    box-shadow var(--duration-fast) var(--ease-out);
}
input:focus {
  border-color: var(--app-focus);
  outline: 2px solid var(--app-focus-ring);
  outline-offset: 1px;
}
.profile-hint {
  margin: 0 0 16px;
  color: var(--app-muted);
  font-size: 11px;
  line-height: 1.7;
}
.profile-error {
  margin: 0 0 14px;
  color: var(--app-danger);
  font-size: 11px;
  line-height: 1.7;
}
.profile-success {
  margin: 0 0 14px;
  color: var(--app-success);
  font-size: 11px;
  line-height: 1.7;
}
button {
  padding: 10px 18px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--app-accent);
  color: var(--app-on-accent);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  box-shadow: var(--shadow-xs);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    transform var(--duration-instant) var(--ease-out);
}
button:not(:disabled):active {
  transform: scale(0.97);
}
button:hover {
  background: var(--app-accent-hover);
}
button:focus-visible {
  outline: 2px solid var(--app-focus);
  outline-offset: 3px;
}
input:disabled,
button:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
