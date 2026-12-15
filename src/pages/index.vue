<script setup lang="ts">
import { onBeforeRouteLeave } from "vue-router";
import { ref } from "vue";
import WorkspaceApp from "~/components/exposed/WorkspaceApp.vue";

const route = useRoute();
const app = ref<InstanceType<typeof WorkspaceApp>>();
// 仅开发构建用于浏览器测试嵌入形态；独立页面始终使用完整外壳。
const embedPreview = import.meta.dev && route.query.embed === "1";

onBeforeRouteLeave(async () => (await app.value?.flush()) ?? true);
</script>

<template>
  <WorkspaceApp ref="app" :mode="embedPreview ? 'embed' : 'full'" />
</template>
