<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { AdminSessionRecord, AdminUserDetail } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime, shortId } from "~/components/admin/format";
import { adminApi, type AdminUserPatch } from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const route = useRoute();
const router = useRouter();
const userId = computed(() => String(route.params.id));
const user = ref<AdminUserDetail | null>(null);
const loading = ref(true);
const error = ref("");
const notice = ref("");
const formName = ref("");
const formEmail = ref("");
const savingProfile = ref(false);
const profileNotice = ref("");
const profileError = ref("");
const password = ref("");
const resetting = ref(false);
const passwordNotice = ref("");
const passwordError = ref("");
const acting = ref(false);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const detail = await adminApi.users.get(userId.value);

    user.value = detail;
    formName.value = detail.name;
    formEmail.value = detail.email;
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "无法读取用户详情，请重试";
  } finally {
    loading.value = false;
  }
}

async function saveProfile() {
  if (savingProfile.value || !user.value) return;
  const name = formName.value.trim();
  const email = formEmail.value.trim();
  const patch: AdminUserPatch = {};

  if (!name && !email) {
    profileError.value = "昵称和邮箱不能同时为空。";

    return;
  }

  if (name !== user.value.name) patch.name = name;
  if (email !== user.value.email) patch.email = email;
  if (!patch.name && !patch.email) {
    profileNotice.value = "没有需要保存的修改。";

    return;
  }

  savingProfile.value = true;
  profileError.value = "";
  profileNotice.value = "";
  try {
    const summary = await adminApi.users.update(userId.value, patch);

    if (user.value) user.value = { ...user.value, ...summary };
    formName.value = summary.name;
    formEmail.value = summary.email;
    profileNotice.value = "已保存用户资料。";
  } catch (cause) {
    profileError.value =
      cause instanceof Error ? cause.message : "保存用户资料失败，请重试";
  } finally {
    savingProfile.value = false;
  }
}

async function resetPassword() {
  if (resetting.value || !user.value) return;
  const next = password.value;

  if (next.length < 12 || next.length > 256) {
    passwordError.value = "密码需为 12–256 个字符。";

    return;
  }

  const confirmed = await confirmDialog({
    title: "重置密码",
    message: `确定重置 ${user.value.email} 的密码？该用户需要使用新密码重新登录。`,
    confirmLabel: "重置密码",
    danger: true,
  });

  if (!confirmed) return;
  resetting.value = true;
  passwordError.value = "";
  passwordNotice.value = "";
  try {
    await adminApi.users.resetPassword(userId.value, next);
    password.value = "";
    passwordNotice.value = "密码已重置。";
  } catch (cause) {
    passwordError.value =
      cause instanceof Error ? cause.message : "重置密码失败，请重试";
  } finally {
    resetting.value = false;
  }
}

async function revokeAll() {
  if (acting.value || !user.value) return;
  const confirmed = await confirmDialog({
    title: "强制下线",
    message: `确定撤销 ${user.value.email} 的全部登录会话？该用户需要重新登录。`,
    confirmLabel: "强制下线",
    danger: true,
  });

  if (!confirmed) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    const revoked = await adminApi.users.revokeSessions(userId.value);

    notice.value = `已撤销 ${revoked} 个登录会话。`;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "强制下线失败，请重试";
  } finally {
    acting.value = false;
  }
}

async function revokeSession(record: AdminSessionRecord) {
  if (acting.value) return;
  const confirmed = await confirmDialog({
    title: "撤销登录会话",
    message: `确定撤销会话 ${record.tokenPrefix}？`,
    confirmLabel: "撤销会话",
    danger: true,
  });

  if (!confirmed) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.sessions.revoke(record.tokenHash);
    notice.value = `已撤销会话 ${record.tokenPrefix}。`;
    await load();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "撤销会话失败，请重试";
  } finally {
    acting.value = false;
  }
}

async function removeUser() {
  if (acting.value || !user.value) return;
  if (user.value.role === "admin") {
    error.value = "管理员账户受保护，不能在这里删除。";

    return;
  }

  const confirmed = await confirmDialog({
    title: "删除用户",
    message: `确定删除 ${user.value.email} 及其名下工作空间、画布和素材库？该操作不可撤销。`,
    confirmLabel: "删除用户",
    danger: true,
  });

  if (!confirmed) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.users.remove(userId.value);
    await router.push("/admin/users");
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "删除用户失败，请重试";
  } finally {
    acting.value = false;
  }
}

const ready = ref(false);

function onReady() {
  ready.value = true;
  void load();
}

watch(userId, () => {
  if (ready.value) void load();
});
</script>

<template>
  <AdminShell :title="user?.name || '用户详情'" @ready="onReady">
    <template #breadcrumb>
      <NuxtLink to="/admin">管理后台</NuxtLink>
      <span aria-hidden="true">/</span>
      <NuxtLink to="/admin/users">用户</NuxtLink>
      <span aria-hidden="true">/</span>
      <span>{{ user?.email || userId }}</span>
    </template>
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">
        {{ error }}
        <button type="button" class="admin-link" @click="load">重试</button>
      </p>
      <p v-if="loading" class="admin-card admin-empty" role="status">
        正在读取用户详情…
      </p>
      <template v-else-if="user">
        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>用户信息</h2>
              <p>{{ user.email }}</p>
            </div>
            <div class="admin-actions">
              <button
                type="button"
                class="admin-btn"
                :disabled="acting"
                @click="revokeAll"
              >
                强制下线
              </button>
              <button
                type="button"
                class="admin-btn danger"
                :disabled="acting || user.role === 'admin'"
                :title="
                  user.role === 'admin'
                    ? '管理员账户受保护，不能删除'
                    : undefined
                "
                @click="removeUser"
              >
                删除用户
              </button>
            </div>
          </div>
          <dl class="admin-fields">
            <div class="admin-field-row">
              <dt>用户 ID</dt>
              <dd class="admin-mono">{{ user.id }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>邮箱</dt>
              <dd>{{ user.email }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>昵称</dt>
              <dd>{{ user.name || "—" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>角色</dt>
              <dd><AdminBadge :value="user.role" /></dd>
            </div>
            <div class="admin-field-row">
              <dt>登录方式</dt>
              <dd><AdminBadge :value="user.provider" /></dd>
            </div>
            <div class="admin-field-row">
              <dt>Issuer</dt>
              <dd>{{ user.issuer || "—" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>Subject</dt>
              <dd class="admin-mono">{{ user.subject || "—" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>工作空间 / 画布</dt>
              <dd>
                {{ user.workspaceCount }} 个工作空间，{{ user.canvasCount }}
                张画布
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>活跃会话</dt>
              <dd>{{ user.activeSessionCount }} 个</dd>
            </div>
            <div class="admin-field-row">
              <dt>创建时间</dt>
              <dd>{{ formatDateTime(user.createdAt) }}</dd>
            </div>
          </dl>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>修改昵称与邮箱</h2>
              <p>修改邮箱后，用户下次登录需使用新的邮箱。</p>
            </div>
          </div>
          <form class="admin-toolbar" @submit.prevent="saveProfile">
            <label class="admin-field admin-field--grow">
              <span>昵称</span>
              <input
                v-model="formName"
                class="admin-input"
                required
                maxlength="100"
              />
            </label>
            <label class="admin-field admin-field--grow">
              <span>邮箱</span>
              <input
                v-model="formEmail"
                class="admin-input"
                type="email"
                required
              />
            </label>
            <button
              class="admin-btn primary"
              type="submit"
              :disabled="savingProfile"
            >
              {{ savingProfile ? "保存中…" : "保存修改" }}
            </button>
          </form>
          <p v-if="profileNotice" class="admin-success" role="status">
            {{ profileNotice }}
          </p>
          <p v-if="profileError" class="admin-error" role="alert">
            {{ profileError }}
          </p>
        </section>

        <section v-if="user.provider === 'local'" class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>重置密码</h2>
              <p>仅本地账号可以重置密码，新密码需为 12–256 个字符。</p>
            </div>
          </div>
          <form class="admin-toolbar" @submit.prevent="resetPassword">
            <label class="admin-field admin-field--grow">
              <span>新密码</span>
              <input
                v-model="password"
                class="admin-input"
                type="password"
                minlength="12"
                maxlength="256"
                autocomplete="new-password"
                placeholder="输入新的登录密码"
                required
              />
            </label>
            <button class="admin-btn" type="submit" :disabled="resetting">
              {{ resetting ? "重置中…" : "重置密码" }}
            </button>
          </form>
          <p v-if="passwordNotice" class="admin-success" role="status">
            {{ passwordNotice }}
          </p>
          <p v-if="passwordError" class="admin-error" role="alert">
            {{ passwordError }}
          </p>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>名下工作空间</h2>
              <p>共 {{ user.workspaces.length }} 个</p>
            </div>
          </div>
          <div v-if="!user.workspaces.length" class="admin-empty">
            该用户名下没有工作空间。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">名称</th>
                  <th scope="col">文件夹</th>
                  <th scope="col">画布</th>
                  <th scope="col">状态</th>
                  <th scope="col">更新时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="workspace in user.workspaces" :key="workspace.id">
                  <td>
                    <NuxtLink
                      class="admin-link"
                      :to="`/admin/workspaces/${workspace.id}`"
                    >
                      {{ workspace.name }}
                    </NuxtLink>
                  </td>
                  <td>{{ workspace.folderCount }}</td>
                  <td>{{ workspace.canvasCount }}</td>
                  <td><AdminBadge :value="workspace.status" /></td>
                  <td class="admin-table__cell-nowrap">
                    {{ formatDateTime(workspace.updatedAt) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>近期画布</h2>
              <p>共 {{ user.recentCanvases.length }} 张</p>
            </div>
          </div>
          <div v-if="!user.recentCanvases.length" class="admin-empty">
            该用户没有近期画布。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">名称</th>
                  <th scope="col">工作空间</th>
                  <th scope="col">同步模式</th>
                  <th scope="col">状态</th>
                  <th scope="col">更新时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="canvas in user.recentCanvases" :key="canvas.id">
                  <td>
                    <NuxtLink
                      class="admin-link"
                      :to="`/admin/canvases/${canvas.id}`"
                    >
                      {{ canvas.name }}
                    </NuxtLink>
                  </td>
                  <td>
                    <NuxtLink
                      class="admin-link"
                      :to="`/admin/workspaces/${canvas.workspaceId}`"
                    >
                      {{ canvas.workspaceName }}
                    </NuxtLink>
                  </td>
                  <td><AdminBadge :value="canvas.syncMode" /></td>
                  <td><AdminBadge :value="canvas.status" /></td>
                  <td class="admin-table__cell-nowrap">
                    {{ formatDateTime(canvas.updatedAt) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>活跃登录会话</h2>
              <p>共 {{ user.sessions.length }} 个</p>
            </div>
            <NuxtLink
              class="admin-btn small"
              :to="`/admin/sessions?userId=${user.id}`"
            >
              查看全部会话
            </NuxtLink>
          </div>
          <div v-if="!user.sessions.length" class="admin-empty">
            该用户没有活跃登录会话。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">令牌前缀</th>
                  <th scope="col">到期时间</th>
                  <th scope="col">状态</th>
                  <th scope="col">
                    <span class="admin-sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in user.sessions" :key="item.tokenHash">
                  <td class="admin-mono" :title="item.tokenHash">
                    {{ item.tokenPrefix || shortId(item.tokenHash) }}
                  </td>
                  <td class="admin-table__cell-nowrap">
                    {{ formatDateTime(item.expiresAt) }}
                  </td>
                  <td>
                    <AdminBadge :value="item.expired ? 'expired' : 'active'" />
                  </td>
                  <td class="admin-table__cell-actions">
                    <button
                      type="button"
                      class="admin-btn small"
                      :disabled="acting"
                      @click="revokeSession(item)"
                    >
                      撤销
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>个人素材库</h2>
            </div>
            <NuxtLink class="admin-btn small" to="/admin/libraries">
              查看素材库列表
            </NuxtLink>
          </div>
          <dl v-if="user.library" class="admin-fields">
            <div class="admin-field-row">
              <dt>Revision</dt>
              <dd>{{ user.library.revision }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>Object key</dt>
              <dd class="admin-mono">{{ user.library.objectKey || "—" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>更新时间</dt>
              <dd>{{ formatDateTime(user.library.updatedAt) }}</dd>
            </div>
          </dl>
          <p v-else class="admin-empty">该用户还没有个人素材库记录。</p>
        </section>
      </template>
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
.admin-card > .admin-toolbar {
  margin-bottom: 10px;
}
</style>
