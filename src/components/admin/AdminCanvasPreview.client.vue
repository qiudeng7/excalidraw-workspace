<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import "~/assets/editor-layout.css";
import type { ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";
import type { AdminCanvasPreview } from "#shared/admin";

const props = defineProps<{ scene: AdminCanvasPreview["scene"] }>();
const { theme } = useTheme();
const host = ref<HTMLDivElement>();
let root: Root | undefined;

function render() {
  if (!root) return;
  const initialData = {
    elements: props.scene.elements,
    appState: {
      ...props.scene.appState,
      viewModeEnabled: true,
    },
    files: props.scene.files,
  } as ExcalidrawInitialDataState;

  root.render(
    createElement(Excalidraw, {
      viewModeEnabled: true,
      handleKeyboardGlobally: false,
      langCode: "zh-CN",
      theme: theme.value,
      initialData,
    }),
  );
}

watch(theme, render);
onMounted(() => {
  if (!host.value) return;
  root = createRoot(host.value);
  render();
});
onBeforeUnmount(() => {
  root?.unmount();
  root = undefined;
});
</script>

<template>
  <div class="admin-canvas-preview">
    <div ref="host" class="canvas-host admin-canvas-preview__host" />
  </div>
</template>

<style scoped>
.admin-canvas-preview {
  position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.admin-canvas-preview__host {
  width: 100%;
  height: 100%;
}
</style>
