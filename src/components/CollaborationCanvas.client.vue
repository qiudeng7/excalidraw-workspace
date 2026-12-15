<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  Excalidraw,
  MainMenu,
  CaptureUpdateAction,
  FONT_FAMILY,
  serializeAsJSON,
  restoreElements,
  newElementWith,
} from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import "@excalidraw/excalidraw/index.css";
import "~/assets/editor-layout.css";
import type {
  AppState,
  ExcalidrawImperativeAPI,
  ExcalidrawProps,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types";
import type { Operation } from "#shared/collaboration/types";
import {
  createDefaultUserSettings,
  type CanvasDocument,
  type CanvasScene,
  type UserSettings,
} from "#shared/contracts";
import { wins, canonical } from "#shared/collaboration/merge";
import type { Element } from "#shared/collaboration/types";
import { collaborationSession } from "~/lib/collaboration/session";
import type { CanvasResources } from "~/lib/canvasResources";
import type { EditorHandle } from "~/lib/editor";
import { createEditorSearch } from "~/lib/editor-search";
import { defaultEditorTool } from "~/lib/editorTools";
import { confirmDialog } from "~/lib/dialogs";
import { getTabScope } from "~/lib/persistence";
import {
  richTextRecoveryStorageKey,
  readRichTextRecovery,
  writeRichTextRecovery,
  downloadRichTextRecovery,
} from "~/lib/richTextRecovery";
import {
  captureEditorHistory,
  restoreEditorHistory,
} from "~/lib/editorHistory";

const props = defineProps<{
  canvasId: string;
  userId?: string;
  token?: string;
  scope: string;
  initialDocument?: CanvasDocument;
  userSettings?: UserSettings;
  resources?: CanvasResources;
  settingsOpen?: boolean;
  embedded?: boolean;
}>();
const emit = defineEmits<{
  ready: [];
  status: [message: string];
  realtime: [message: string];
  title: [name: string];
  participants: [count: number, label: string];
  access: [role: string, mode: string];
}>();
const settings = computed(
  () => props.userSettings ?? createDefaultUserSettings(),
);
const host = useTemplateRef<HTMLDivElement>("host");
const { theme, preference, setPreference } = useTheme();
const session = collaborationSession({
  canvasId: props.canvasId,
  userId: props.userId,
  token: props.token,
  scope: props.scope,
});
const error = ref("");
const textRecovery = ref<ExcalidrawElement>();
const textRecoveryPersisted = ref(false);
let textRecoveryKey = "";

function preserveText(element: ExcalidrawElement) {
  textRecovery.value = JSON.parse(JSON.stringify(element));
  textRecoveryPersisted.value = writeRichTextRecovery(textRecoveryKey, element);
}

function clearTextRecovery() {
  textRecovery.value = undefined;
  textRecoveryPersisted.value = false;
  try {
    if (textRecoveryKey) localStorage.removeItem(textRecoveryKey);
  } catch (cause) {
    console.warn("无法清除富文本恢复副本", cause);
  }
}

async function recoverText() {
  if (!editor || !session.editable || !textRecovery.value) return;
  const source = textRecovery.value;
  const copy = {
    ...source,
    id: crypto.randomUUID(),
    containerId: null,
    boundElements: null,
    groupIds: [],
    frameId: null,
    x: source.x + 24,
    y: source.y + 24,
    isDeleted: false,
    version: 1,
    versionNonce: Math.floor(Math.random() * 0x7fffffff),
    updated: Date.now(),
    created: Date.now(),
  };

  editor.updateScene({
    elements: [...editor.getSceneElementsIncludingDeleted(), copy] as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  capture();
  try {
    await session.flush();
    clearTextRecovery();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "恢复副本同步失败";
  }
}

const dirty = ref(false);
const readOnly = ref(true);
const recovery = ref(false);
const discarding = ref(false);
const initialized = ref(false);
let root: Root | undefined;
let editor: ExcalidrawImperativeAPI | undefined;
let alive = true;
let applying = false;
let hydrating = false;
let lastScene = "";
let libraryInjected = false;
let unsubscribe: (() => void) | undefined;
let lastPresence = 0;
let previousReadOnly = true;
let lastPeers = "";
let renderState = "";
let historyPreconditions: Operation["preconditions"];
let displayedElements: readonly ExcalidrawElement[] = [];
const entry = props.resources?.canvases.get(props.canvasId);
const initialTool =
  (entry?.editorContext?.activeTool as AppState["activeTool"] | undefined) ??
  defaultEditorTool(navigator);
const initialHistory = entry?.editorContext?.history;
const historyGeneration = entry?.historyGeneration;
let historyRestorePending = true;
const initialViewGeneration = session.viewGeneration;
let confirmedThisMount = false;
const canEdit = () => confirmedThisMount && session.editable;

function applySession() {
  if (!alive) return;
  if (session.viewGeneration > initialViewGeneration) confirmedThisMount = true;
  error.value = session.message;
  dirty.value = session.dirty;
  readOnly.value = !canEdit();
  recovery.value = session.status === "recovery";
  emit(
    "status",
    confirmedThisMount || session.message
      ? session.statusText
      : "正在校验版本…",
  );
  if (session.view) {
    emit("access", session.view.access.role, session.view.access.viewMode);
    emit("title", session.view.name);
  }

  emit("realtime", session.realtimeText);
  const groups = new Map<string, { name: string; sessions: number }>();

  if (session.view?.access.viewMode === "live")
    groups.set(session.view.access.principalId, {
      name: session.view.access.name,
      sessions: 1,
    });
  for (const peer of session.peers.values()) {
    const id = String(peer.id);
    const group = groups.get(id) ?? {
      name: String(peer.username ?? "访客"),
      sessions: 0,
    };

    group.sessions++;
    groups.set(id, group);
  }

  emit(
    "participants",
    session.view?.access.viewMode === "live" ? session.participants : 0,
    [...groups.values()]
      .map(
        (group) =>
          `${group.name}${group.sessions > 1 ? `（${group.sessions} 个会话）` : ""}`,
      )
      .join("、"),
  );
  const nextRenderState = JSON.stringify([
    canEdit(),
    session.view?.access.viewMode,
  ]);

  if (nextRenderState !== renderState) {
    renderState = nextRenderState;
    root?.render(createElement(CanvasEditor));
  }

  if (!editor || !session.view || !confirmedThisMount) return;
  const editing = editor.getAppState().editingTextElement;

  if (editing) {
    const local = editor
      .getSceneElementsIncludingDeleted()
      .find((element) => element.id === editing.id);
    const remote = (session.view.scene.elements as Element[]).find(
      (element) => element.id === editing.id,
    );

    if (
      local?.type === "text" &&
      local.richText &&
      (!session.editable ||
        (remote &&
          wins(remote, local as unknown as Element) &&
          canonical(remote) !== canonical(local)))
    ) {
      preserveText(local);
      applying = true;
      try {
        flushSync(() => editor!.cancelTextEditing());
      } finally {
        applying = false;
      }
    }
  }

  if (previousReadOnly && canEdit()) {
    flushSync(() => root?.render(createElement(CanvasEditor)));
    flushSync(() =>
      editor!.updateScene({
        appState: { viewModeEnabled: false },
        captureUpdate: CaptureUpdateAction.NEVER,
      }),
    );
  }

  previousReadOnly = !canEdit();
  const peers = JSON.stringify([...session.peers]);

  if (peers !== lastPeers) {
    lastPeers = peers;
    editor.updateScene({
      collaborators: new Map(
        [...session.peers].map(([id, peer]) => [id, peer]),
      ) as never,
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }

  const value = session.value;
  const fingerprint = JSON.stringify(value);
  const state = editor.getAppState();

  // Let the active local interaction finish; onChange flushes the canonical scene afterward.
  if (
    state.editingTextElement ||
    state.newElement ||
    state.selectedElementsAreBeingDragged ||
    state.resizingElement
  )
    return;
  if (fingerprint === lastScene) return;
  applying = true;
  try {
    const firstInstall = !initialized.value;

    if (firstInstall) {
      editor.history.clear();
      initialized.value = true;
    }

    editor.addFiles(Object.values(value.files) as never);
    flushSync(() =>
      editor!.updateScene({
        elements: restoreElements(value.elements as never, null),
        appState: value.appState as never,
        collaborators: new Map(
          [...session.peers].map(([id, peer]) => [id, peer]),
        ) as never,
        captureUpdate: CaptureUpdateAction.NEVER,
      }),
    );
    displayedElements = editor.getSceneElementsIncludingDeleted();
    lastScene = fingerprint;
    if (firstInstall) emit("ready");
  } finally {
    applying = false;
  }
}

async function ensureLibrary() {
  if (
    !props.resources ||
    settings.value.features.disableDefaultSidebar ||
    libraryInjected ||
    hydrating
  )
    return;
  hydrating = true;
  try {
    await props.resources.ensureLibrary();
    if (!alive || !editor || props.resources.libraryStatus !== "ready") return;
    root?.render(createElement(CanvasEditor));
    await editor.updateLibrary({
      libraryItems: props.resources.library?.value as never,
      merge: false,
    });
    libraryInjected = true;
  } catch (cause) {
    error.value = `素材库加载失败：${cause instanceof Error ? cause.message : "未知错误"}`;
  } finally {
    hydrating = false;
  }
}

const onChange: NonNullable<ExcalidrawProps["onChange"]> = (
  elements,
  appState,
  files,
) => {
  if (!alive || !initialized.value) return;
  if (
    historyRestorePending &&
    editor &&
    canEdit() &&
    !appState.viewModeEnabled
  ) {
    historyRestorePending = false;
    restoreEditorHistory(
      editor,
      initialHistory,
      session.value,
      session.view?.epoch ?? "",
    );
  }

  if (applying) return;
  if (entry)
    entry.editorContext = {
      ...entry.editorContext,
      viewModeEnabled: appState.viewModeEnabled,
      activeTool: canEdit()
        ? { ...appState.activeTool }
        : (entry.editorContext?.activeTool ?? initialTool),
      viewport: {
        scrollX: appState.scrollX,
        scrollY: appState.scrollY,
        zoom: { ...appState.zoom },
      },
    };
  const previousElements = displayedElements;

  displayedElements = elements;
  if (
    appState.openSidebar?.name === "default" &&
    (!appState.openSidebar.tab || appState.openSidebar.tab === "library")
  )
    void ensureLibrary();
  if (canEdit()) {
    const serialized = JSON.parse(
      serializeAsJSON(elements, appState, files, "local"),
    ) as CanvasScene;
    const present = new Set(elements.map((element) => element.id));

    // Imports/reset can omit old elements entirely. Only delete elements the
    // local editor actually displayed, never remote additions deferred during a drag.
    serialized.elements.push(
      ...previousElements
        .filter((element) => !element.isDeleted && !present.has(element.id))
        .map((element) => newElementWith(element, { isDeleted: true })),
    );

    if (session.update(serialized, historyPreconditions))
      historyPreconditions = undefined;
  }

  if (
    !appState.editingTextElement &&
    !appState.newElement &&
    !appState.selectedElementsAreBeingDragged &&
    !appState.resizingElement
  )
    queueMicrotask(applySession);
};

function capture() {
  if (editor)
    onChange(
      editor.getSceneElementsIncludingDeleted(),
      editor.getAppState(),
      editor.getFiles(),
    );
  if (
    editor &&
    entry?.editorContext &&
    !historyRestorePending &&
    historyGeneration === entry.historyGeneration
  )
    entry.editorContext.history = captureEditorHistory(
      editor,
      session.view?.epoch ?? "",
    );
}

async function flush() {
  capture();
  await session.flush();
  await props.resources?.library?.flush();
}

async function checkpoint() {
  capture();
  await session.checkpoint();
  await props.resources?.library?.checkpoint();
}

async function saveManually() {
  try {
    await flush();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "同步失败";
  }
}

function downloadFile(content: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "application/json" }),
  );
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadTextRecovery() {
  if (textRecovery.value)
    void downloadRichTextRecovery(
      textRecovery.value,
      session.view?.name ?? props.initialDocument?.name ?? "画布",
    );
}

function download() {
  capture();
  const value =
    session.value.elements.length || session.view
      ? session.value
      : props.initialDocument?.scene;

  downloadFile(
    JSON.stringify({
      type: "excalidraw",
      version: 2,
      source: location.origin,
      ...value,
    }),
    `${session.view?.name ?? props.initialDocument?.name ?? "画布"}-本地备份.excalidraw`,
  );
}

async function discardDraft() {
  const confirmed = await confirmDialog({
    title: "放弃未同步草稿",
    message:
      "请先下载本地备份。继续将放弃当前未同步草稿，重新读取云端内容，无法撤销。当前账号若只有查看权限，重新读取后仍为只读。",
    confirmLabel: "放弃并重新读取",
    danger: true,
  });

  if (!confirmed || discarding.value) return;
  discarding.value = true;
  try {
    if (await session.discardDraft(confirmed)) {
      editor?.history.clear();
      historyRestorePending = false;
      props.resources?.releaseEditorHistory(props.canvasId);
    }
  } finally {
    discarding.value = false;
  }
}

function beforeUnload(event: BeforeUnloadEvent) {
  if (session.dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
}

function shortcut(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    event.stopPropagation();
    if (!props.settingsOpen && !readOnly.value) void saveManually();
  }
}

const search = createEditorSearch(
  () => editor,
  () => props.canvasId,
  () => host.value,
);

defineExpose<EditorHandle & { checkpoint(): Promise<void> }>({
  readSearchScene: search.readSearchScene,
  locateElement: search.locateElement,
  capture,
  flush,
  checkpoint,
  saveManually,
  refresh: () => session.refresh(),
});

function CanvasEditor() {
  const flags = settings.value;

  return createElement(Excalidraw, {
    customColorPaletteStorageKey: props.userId
      ? `workspace:color-palette:v1:${encodeURIComponent(props.userId)}`
      : undefined,
    handleKeyboardGlobally: false,
    syncReadOnly: !canEdit(),
    viewModeEnabled: canEdit() ? undefined : true,
    isCollaborating: session.view?.access.viewMode === "live",
    libraryReady:
      !!props.resources &&
      props.resources.libraryStatus === "ready" &&
      !flags.features.disableDefaultSidebar,
    libraryPreview: props.resources?.libraryPreview as never,
    canvasSampling: flags.debug.sampling,
    canvasRenderingOptions: flags.debug.renderingOptions,
    arrowBindingOptimization: flags.features.edgeBinding,
    shortArrowheads: flags.features.shortArrowheads,
    ctrlMultiSelect: flags.features.ctrlMultiSelect,
    arrowSelectionHighlight: flags.features.arrowSelectionHighlight,
    UIOptions: {
      defaultSidebar:
        !!props.resources && !flags.features.disableDefaultSidebar,
    },
    langCode: "zh-CN",
    theme: theme.value,
    onThemeChange: setPreference,
    children: createElement(
      MainMenu,
      null,
      ...(session.view?.access.role !== "viewer"
        ? [
            createElement(MainMenu.DefaultItems.LoadScene, { key: "load" }),
            createElement(MainMenu.DefaultItems.ClearCanvas, { key: "clear" }),
          ]
        : []),
      createElement(MainMenu.DefaultItems.Export, { key: "export" }),
      createElement(MainMenu.DefaultItems.SaveAsImage, { key: "image" }),
      createElement(MainMenu.DefaultItems.SearchMenu, { key: "search" }),
      createElement(MainMenu.DefaultItems.CommandPalette, { key: "commands" }),
      createElement(MainMenu.DefaultItems.Help, { key: "help" }),
      !props.embedded &&
        createElement(MainMenu.DefaultItems.ToggleTheme, {
          key: "theme",
          allowSystemTheme: true,
          theme: preference.value,
        }),
      ...(session.view?.access.role !== "viewer"
        ? [
            createElement(MainMenu.DefaultItems.ChangeCanvasBackground, {
              key: "background",
            }),
          ]
        : []),
    ),
    initialData: {
      ...(props.initialDocument?.scene ?? session.value),
      appState: {
        ...entry?.editorContext?.viewport,
        activeTool: initialTool,
        viewBackgroundColor: String(
          props.initialDocument?.scene.appState.viewBackgroundColor ??
            "#ffffff",
        ),
        currentItemFontFamily: flags.features.nunitoFont
          ? FONT_FAMILY.Nunito
          : FONT_FAMILY.Excalifont,
        currentItemRoughness: flags.features.formalLines ? 0 : 1,
        currentItemFillStyle: flags.features.solidFill ? "solid" : "hachure",
      },
    } as ExcalidrawInitialDataState,
    onInitialize: (api) => {
      editor = api;
      applySession();
    },
    onChange,
    onBeforeHistoryAction: () => {
      const preconditions = Object.fromEntries(
        editor!
          .getSceneElementsIncludingDeleted()
          .map((element) => [
            element.id,
            { version: element.version, versionNonce: element.versionNonce },
          ]),
      );

      historyPreconditions = preconditions;
      setTimeout(() => {
        if (historyPreconditions === preconditions)
          historyPreconditions = undefined;
      }, 500);
    },
    onPointerUpdate: (value) => {
      if (Date.now() - lastPresence < 60) return;
      lastPresence = Date.now();
      session.presence({
        pointer: value.pointer,
        selectedElementIds: editor?.getAppState().selectedElementIds ?? {},
      });
    },
    onLibraryChange: (items) => {
      if (
        libraryInjected &&
        !hydrating &&
        props.resources?.library &&
        JSON.stringify(items) !== JSON.stringify(props.resources.library.value)
      )
        props.resources.library.update([...items]);
    },
    onPaste: () => canEdit(),
  });
}

watch(
  () => [
    settings.value.features.nunitoFont,
    settings.value.features.formalLines,
    settings.value.features.solidFill,
  ],
  (next, previous) => {
    if (!editor) return;
    const state = editor.getAppState();

    editor.updateScene({
      appState: {
        currentItemFontFamily:
          next[0] !== previous[0]
            ? next[0]
              ? FONT_FAMILY.Nunito
              : FONT_FAMILY.Excalifont
            : state.currentItemFontFamily,
        currentItemRoughness:
          next[1] !== previous[1]
            ? next[1]
              ? 0
              : 1
            : state.currentItemRoughness,
        currentItemFillStyle:
          next[2] !== previous[2]
            ? next[2]
              ? "solid"
              : "hachure"
            : state.currentItemFillStyle,
      },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  },
);
watch(
  () => [settings.value, theme.value, preference.value],
  () => root?.render(createElement(CanvasEditor)),
  { deep: true },
);
onMounted(async () => {
  try {
    textRecoveryKey = await richTextRecoveryStorageKey(
      props,
      await getTabScope(),
    );
    if (!alive) return;
    textRecovery.value = readRichTextRecovery(textRecoveryKey);
    textRecoveryPersisted.value = !!textRecovery.value;
  } catch (cause) {
    console.warn("读取富文本恢复副本失败", cause);
  }

  if (!alive) return;
  root = createRoot(host.value!);
  root.render(createElement(CanvasEditor));
  unsubscribe = session.subscribe(applySession);
  window.addEventListener("beforeunload", beforeUnload);
  window.addEventListener("keydown", shortcut, true);
  void session.start();
  applySession();
});
onBeforeUnmount(() => {
  search.dispose();
  const active = editor?.getAppState().editingTextElement;

  if (active && session.dirty) {
    const local = editor
      ?.getSceneElementsIncludingDeleted()
      .find((element) => element.id === active.id);

    if (local?.type === "text" && local.richText) preserveText(local);
  }

  capture();
  alive = false;
  unsubscribe?.();
  root?.unmount();
  editor = undefined;
  window.removeEventListener("beforeunload", beforeUnload);
  window.removeEventListener("keydown", shortcut, true);
  void session
    .checkpoint()
    .catch((cause) => console.warn("协作草稿写入失败", cause));
});
</script>

<template>
  <div class="collaboration-editor">
    <div v-if="error" class="save-notice" :role="readOnly ? 'alert' : 'status'">
      <span>{{ error }}</span
      ><button type="button" @click="download">下载本地备份</button>
      <button type="button" @click="session.start()">重新连接</button>
      <button
        v-if="recovery && dirty"
        type="button"
        :disabled="discarding"
        @click="discardDraft"
      >
        放弃草稿并重新读取
      </button>
      <button v-if="!dirty" type="button" @click="session.refresh()">
        重新读取
      </button>
    </div>
    <div
      v-if="textRecovery"
      class="text-recovery"
      :role="textRecoveryPersisted ? 'status' : 'alert'"
    >
      <span v-if="textRecoveryPersisted"
        >文字编辑已结束，本地富文本副本已保留。</span
      >
      <span v-else
        >文字编辑已结束，副本仅保留在当前页面；尚未写入浏览器，请刷新前下载。</span
      >
      <button v-if="!readOnly" type="button" @click="recoverText">
        恢复为新文字
      </button>
      <button type="button" @click="downloadTextRecovery">下载文字副本</button>
      <button type="button" @click="clearTextRecovery">忽略</button>
    </div>
    <div
      ref="host"
      class="canvas-host"
      :class="
        settings.features.bottomToolbar ? 'toolbar-bottom' : 'toolbar-top'
      "
    />
  </div>
</template>

<style scoped>
.text-recovery {
  position: absolute;
  bottom: 5rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  max-width: calc(100% - 2rem);
  padding: 0.6rem 0.9rem;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-lg);
  background: var(--app-surface);
  color: var(--app-text);
  box-shadow: var(--shadow-sm);
  font-size: 0.8rem;
  animation: ui-fade-up var(--duration-normal) var(--ease-out);
}
.text-recovery button {
  flex-shrink: 0;
  font: inherit;
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
  text-decoration: underline;
  transition:
    color var(--duration-fast) var(--ease-out),
    transform var(--duration-instant) var(--ease-out);
  border-radius: var(--radius-xs);
}
.text-recovery button:not(:disabled):active {
  transform: scale(0.97);
}

.collaboration-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.canvas-host {
  flex: 1;
  min-height: 0;
}
.save-notice {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 8px 16px;
  background: var(--app-warning-bg);
  font-size: 13px;
}
.save-notice span {
  flex: 1 1 220px;
  min-width: 0;
}
.save-notice button {
  white-space: nowrap;
}
</style>
