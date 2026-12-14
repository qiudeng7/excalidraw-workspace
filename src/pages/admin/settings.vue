<script setup lang="ts">
import { ref } from "vue";
import AdminOidcProviders from "~/components/admin/AdminOidcProviders.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { adminApi } from "~/lib/adminApi";

const registrationEnabled = ref(false);
const loading = ref(true);
const busy = ref(false);
const error = ref("");
const notice = ref("");

async function load() {
  loading.value = true;
  error.value = "";
  try {
    registrationEnabled.value = await adminApi.settings.get();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "无法读取站点设置，请重试";
  } finally {
    loading.value = false;
  }
}

async function toggleRegistration(event: Event) {
  const input = event.target as HTMLInputElement;

  if (busy.value) {
    input.checked = registrationEnabled.value;

    return;
  }

  const next = input.checked;

  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const actual = await adminApi.settings.setRegistration(next);

    registrationEnabled.value = actual;
    input.checked = actual;
    notice.value = actual ? "已开放新用户注册。" : "已关闭新用户注册。";
  } catch (cause) {
    input.checked = registrationEnabled.value;
    error.value =
      cause instanceof Error ? cause.message : "修改开放注册状态失败，请重试";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AdminShell title="站点与登录配置" @ready="load">
    <div class="admin-page">
      <section class="admin-card">
        <div class="admin-card__header">
          <div>
            <h2>开放注册</h2>
            <p>
              关闭后不再接受新用户注册，已有账户仍可正常登录。管理员始终可以通过身份源自动创建账户的规则保持不变。
            </p>
          </div>
        </div>
        <p v-if="loading" class="admin-empty" role="status">
          正在读取站点设置…
        </p>
        <template v-else>
          <label class="admin-registration">
            <input
              type="checkbox"
              class="admin-checkbox"
              :checked="registrationEnabled"
              :disabled="busy"
              @change="toggleRegistration"
            />
            <span>
              <strong>允许新用户注册</strong>
              <small>
                当前状态：{{
                  registrationEnabled ? "已开放注册" : "已关闭注册"
                }}
              </small>
            </span>
          </label>
          <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
        </template>
        <p v-if="error" class="admin-error" role="alert">
          {{ error }}
          <button type="button" class="admin-link" @click="load">重试</button>
        </p>
      </section>
      <section class="admin-card">
        <AdminOidcProviders />
      </section>
    </div>
  </AdminShell>
</template>

<style scoped>
.admin-card :deep(.oidc-settings) {
  padding: 0;
  border-bottom: 0;
}
.admin-registration {
  display: inline-flex;
  align-items: flex-start;
  gap: 10px;
  margin: 2px 0 10px;
  cursor: pointer;
}
.admin-registration > span {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.admin-registration strong {
  font-size: 12px;
  font-weight: 500;
}
.admin-registration small {
  color: var(--app-muted);
  font-size: 11px;
}
</style>
