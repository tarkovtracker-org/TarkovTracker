<script setup lang="ts">
  import { Controls } from '@vue-flow/controls';
  import { VueFlow, useVueFlow } from '@vue-flow/core';
  import { MiniMap } from '@vue-flow/minimap';
  import { storeToRefs } from 'pinia';
  import {
    focusedElementWithin,
    type PanZoomDirections,
    useKeyboardPanZoom,
  } from '@/composables/useKeyboardPanZoom';
  import { useMapResize } from '@/composables/useMapResize';
  import { useRouteSearchQuery } from '@/composables/useRouteSearchQuery';
  import { LG_BREAKPOINT_PX } from '@/composables/useSharedBreakpoints';
  import { useTaskGraphData } from '@/features/tasks/composables/useTaskGraphData';
  import { layoutTaskGraph } from '@/features/tasks/taskGraphLayout';
  import TaskGraphNode from '@/features/tasks/TaskGraphNode.vue';
  import {
    clampViewportToGraph,
    coversMostOfGraph,
    graphLayoutBounds as getLayoutBounds,
    type GraphViewport,
    hasMeasuredWidth,
    isMeasuredNode,
    isSameViewport,
    nodesBoundingRect,
    stepGraphViewport,
  } from '@/features/tasks/taskGraphViewport';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
  import { normalizeSecondaryView } from '@/utils/taskTypeFilters';
  import type { TaskNodeData, TaskNodeStatus } from '@/features/tasks/composables/useTaskGraphData';
  import type { GraphNode, Node } from '@vue-flow/core';
  import '@vue-flow/core/dist/style.css';
  import '@vue-flow/controls/dist/style.css';
  import '@vue-flow/minimap/dist/style.css';
  const props = defineProps<{
    allowedTaskIds?: Set<string> | null;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const router = useRouter();
  const preferencesStore = usePreferencesStore();
  const { getTaskTraderView } = storeToRefs(preferencesStore);
  const { lgAndUp: isLgAndUp } = useSharedBreakpoints();
  const { searchQuery } = useRouteSearchQuery();
  // Carry saved list filters too: an explicit trader query makes the route apply missing defaults.
  const tradersViewLink = computed(() => ({
    path: TASK_ROUTE_PATHS.traders,
    query: {
      trader: getTaskTraderView.value,
      status: normalizeSecondaryView(preferencesStore.taskSecondaryView ?? 'available'),
      sort: preferencesStore.getTaskSortMode,
      sortDir: preferencesStore.getTaskSortDirection,
      ...(searchQuery.value ? { q: searchQuery.value } : {}),
    },
  }));
  const focusedTaskId = ref<string | null>(null);
  const isFocusChainIsolated = ref(false);
  const traderId = computed(() => getTaskTraderView.value || '');
  const allowedTaskIds = computed(() => props.allowedTaskIds ?? null);
  const inspector = ref<HTMLElement | null>(null);
  const {
    nodes: rawNodes,
    edges: rawEdges,
    selectedTask,
  } = useTaskGraphData(traderId, focusedTaskId, allowedTaskIds);
  const visibleNodes = computed<Node<TaskNodeData>[]>(() => {
    if (!focusedTaskId.value || !isFocusChainIsolated.value) return rawNodes.value;
    return rawNodes.value.filter((node) => node.data?.isInFocusChain);
  });
  const visibleNodeIds = computed(() => new Set(visibleNodes.value.map((node) => node.id)));
  const visibleEdges = computed(() =>
    rawEdges.value.filter(
      (edge) => visibleNodeIds.value.has(edge.source) && visibleNodeIds.value.has(edge.target)
    )
  );
  const horizontal = computed(() => preferencesStore.taskGraphHorizontal === true);
  const direction = computed(() =>
    horizontal.value
      ? { icon: 'i-mdi-arrow-right', label: t('page.tasks.graph.flow_horizontal') }
      : { icon: 'i-mdi-arrow-down', label: t('page.tasks.graph.flow_direction') }
  );
  const isolationLabel = computed(() =>
    isFocusChainIsolated.value
      ? t('page.tasks.graph.show_context')
      : t('page.tasks.graph.isolate_chain')
  );
  const layoutNodes = computed<Node<TaskNodeData>[]>(() => {
    if (!visibleNodes.value.length) return [];
    return layoutTaskGraph(visibleNodes.value, visibleEdges.value, horizontal.value ? 'LR' : 'TB');
  });
  const {
    findNode,
    fitBounds,
    fitView,
    getViewport,
    setCenter,
    setViewport,
    updateNodeInternals,
    viewport: flowViewport,
  } = useVueFlow('task-graph');
  const isGraphMounted = ref(false);
  const graphSurfaceRef = ref<HTMLElement | null>(null);
  const isApplyingViewportClamp = ref(false);
  const hasNodes = computed(() => visibleNodes.value.length > 0);
  const {
    isResizing,
    mapHeight: graphHeight,
    mapHeightMax: graphHeightMax,
    mapHeightMin: graphHeightMin,
    onResizeKeydown,
    resizeHandleRef,
    startResize,
  } = useMapResize({
    defaultHeight: 620,
    maxHeightRatio: 0.8,
    minHeight: 360,
    storageKey: 'tasks_graph_height',
  });
  const graphContainerStyle = computed(() => ({
    height: `${graphHeight.value}px`,
  }));
  const focusedTaskName = computed(() => {
    if (!focusedTaskId.value) return '';
    const node = rawNodes.value.find((n) => n.id === focusedTaskId.value);
    return node?.data?.taskName ?? '';
  });
  const graphSignature = computed(() => {
    const nodeIds = layoutNodes.value.map((node) => node.id).sort((a, b) => a.localeCompare(b));
    const edgeIds = visibleEdges.value.map((edge) => edge.id).sort((a, b) => a.localeCompare(b));
    return `${nodeIds.join('|')}::${edgeIds.join('|')}`;
  });
  const graphLayoutBounds = computed(() => getLayoutBounds(layoutNodes.value));
  const focusChainNodeIds = computed(() =>
    layoutNodes.value.filter((node) => node.data?.isInFocusChain).map((node) => node.id)
  );
  const onNodeFocus = async (taskId: string, activation: 'pointer' | 'keyboard') => {
    if (!focusedTaskId.value) {
      isFocusChainIsolated.value = false;
    }
    focusedTaskId.value = taskId;
    if (activation === 'pointer') return;
    await nextTick();
    inspector.value?.focus();
  };
  const onNodeNavigate = (taskId: string) => {
    router.push({ path: '/tasks', query: { task: taskId } });
  };
  const clearFocus = async () => {
    const id = focusedTaskId.value;
    if (!id) return;
    focusedTaskId.value = null;
    isFocusChainIsolated.value = false;
    await nextTick();
    const surface = graphSurfaceRef.value;
    const trigger = Array.from(
      surface?.querySelectorAll<HTMLElement>('[data-graph-task]') ?? []
    ).find((node) => node.dataset.graphTask === id);
    (trigger ?? surface)?.focus({ preventScroll: true });
  };
  const toggleFocusIsolation = () => {
    isFocusChainIsolated.value = !isFocusChainIsolated.value;
  };
  const isGraphKeyboardActive = () =>
    hasNodes.value && isLgAndUp.value && focusedElementWithin(graphSurfaceRef.value) !== null;
  const clampViewportToVisibleGraph = (viewport: GraphViewport) =>
    clampViewportToGraph(viewport, graphLayoutBounds.value, graphSurfaceRef.value);
  const applyGraphKeyboardStep = (elapsedMs: number, directions: PanZoomDirections) => {
    const graphSurface = graphSurfaceRef.value;
    if (!graphSurface) return;
    const viewport = getViewport();
    const nextViewport = clampViewportToVisibleGraph(
      stepGraphViewport(viewport, directions, { elapsedMs, surface: graphSurface })
    );
    if (isSameViewport(nextViewport, viewport)) return;
    void setViewport(nextViewport);
  };
  const focusGraphSurface = () => {
    graphSurfaceRef.value?.focus({ preventScroll: true });
  };
  const resetGraphViewport = async () => {
    graphKeyboard.stop(true);
    if (!isGraphMounted.value || !hasNodes.value) return;
    await nextTick();
    if (!isGraphMounted.value) return;
    await fitView({ duration: 320, interpolate: 'smooth', padding: 0.2 });
  };
  // The graph reads printed keys only; R resets the view.
  const graphKeyboard = useKeyboardPanZoom({
    match: 'key',
    isActive: isGraphKeyboardActive,
    step: applyGraphKeyboardStep,
    shortcuts: [
      {
        letter: 'r',
        trigger: () => {
          void resetGraphViewport();
        },
      },
    ],
  });
  watch(traderId, () => {
    focusedTaskId.value = null;
    isFocusChainIsolated.value = false;
  });
  watch([focusedTaskId, rawNodes], ([taskId, nodes]) => {
    if (!taskId) return;
    if (nodes.some((node) => node.id === taskId)) return;
    focusedTaskId.value = null;
    isFocusChainIsolated.value = false;
  });
  const canClampViewport = () =>
    isGraphMounted.value && hasNodes.value && !isApplyingViewportClamp.value;
  /** Pulls a viewport that drifted off the graph back into view. */
  const clampCurrentViewport = () => {
    if (!canClampViewport()) return;
    const currentViewport = getViewport();
    const clampedViewport = clampViewportToVisibleGraph(currentViewport);
    if (isSameViewport(clampedViewport, currentViewport)) return;
    isApplyingViewportClamp.value = true;
    void setViewport(clampedViewport).finally(() => {
      isApplyingViewportClamp.value = false;
    });
  };
  watch(
    () => [flowViewport.value.x, flowViewport.value.y, flowViewport.value.zoom],
    clampCurrentViewport
  );
  watch([graphHeight, graphSignature], clampCurrentViewport, { flush: 'post' });
  onMounted(() => {
    isGraphMounted.value = true;
    graphKeyboard.addWindowListeners();
  });
  onBeforeUnmount(() => {
    isGraphMounted.value = false;
    graphKeyboard.removeWindowListeners();
    graphKeyboard.stop(true);
  });
  watch(
    [traderId, graphSignature],
    async () => {
      if (!isGraphMounted.value) return;
      await nextTick();
      if (!isGraphMounted.value || focusedTaskId.value || !hasNodes.value) return;
      await fitView({ duration: 300, interpolate: 'smooth', padding: 0.2 });
    },
    { immediate: true }
  );
  const FOCUS_CHAIN_PADDING = { bottom: '28px', left: '20px', right: '20px', top: '28px' } as const;
  const fitWholeGraph = () => fitView({ duration: 300, interpolate: 'smooth', padding: 0.2 });
  const centerOnNode = (node: GraphNode) =>
    setCenter(
      node.position.x + node.dimensions.width / 2,
      node.position.y + node.dimensions.height / 2,
      { duration: 320, interpolate: 'smooth', zoom: Math.max(getViewport().zoom, 0.85) }
    );
  /** Fits the measured chain nodes, or lets Vue Flow measure the chain when none are measured. */
  const fitFocusChain = (chainIds: string[], chainNodes: GraphNode[]) => {
    if (!chainNodes.length) {
      return fitView({
        duration: 380,
        interpolate: 'smooth',
        nodes: chainIds,
        padding: FOCUS_CHAIN_PADDING,
      });
    }
    return fitBounds(nodesBoundingRect(chainNodes), {
      duration: 380,
      interpolate: 'smooth',
      padding: FOCUS_CHAIN_PADDING,
    });
  };
  /** A chain spanning most of the graph centers on its focused task; others are fitted whole. */
  const frameFocusChain = (
    chainIds: string[],
    chainNodes: GraphNode[],
    focusedNode: GraphNode | undefined
  ) => {
    const centersOnTask = coversMostOfGraph(chainIds.length, rawNodes.value.length);
    if (centersOnTask && hasMeasuredWidth(focusedNode)) return centerOnNode(focusedNode);
    return fitFocusChain(chainIds, chainNodes);
  };
  const focusOnChain = (focusedId: string) => {
    const chainIds = focusChainNodeIds.value;
    if (!chainIds.length) return;
    const chainNodes = chainIds.map((nodeId) => findNode(nodeId)).filter(isMeasuredNode);
    const focusedNode = chainNodes.find((node) => node.id === focusedId) ?? findNode(focusedId);
    return frameFocusChain(chainIds, chainNodes, focusedNode);
  };
  const frameFocusTarget = (focusedId: string | null) =>
    focusedId ? focusOnChain(focusedId) : fitWholeGraph();
  watch(
    [focusedTaskId, isFocusChainIsolated],
    async ([nextFocusedId]) => {
      if (!isGraphMounted.value || !hasNodes.value) return;
      await nextTick();
      if (!isGraphMounted.value) return;
      await frameFocusTarget(nextFocusedId);
    },
    { flush: 'post' }
  );
  watch(
    horizontal,
    async () => {
      graphKeyboard.stop(true);
      await nextTick();
      if (!isGraphMounted.value || !graphSurfaceRef.value || !hasNodes.value) return;
      updateNodeInternals([...visibleNodeIds.value]);
      await nextTick();
      if (graphSurfaceRef.value) await frameFocusTarget(focusedTaskId.value);
    },
    { flush: 'post' }
  );
  const legendItems = computed(() => [
    { label: t('common.completed'), colorClass: 'bg-success-500' },
    { label: t('common.available'), colorClass: 'bg-info-500' },
    { label: t('common.locked'), colorClass: 'bg-locked-500' },
    { label: t('common.failed'), colorClass: 'bg-error-500' },
    { label: t('page.tasks.graph.flow_start'), colorClass: 'bg-primary-400' },
    { label: t('page.tasks.graph.flow_end'), colorClass: 'bg-warning-400' },
  ]);
  const MINIMAP_STATUS_COLORS: Record<TaskNodeStatus, string> = {
    completed: 'var(--color-success-500)',
    available: 'var(--color-info-500)',
    locked: 'var(--color-locked-500)',
    failed: 'var(--color-error-500)',
  };
  const minimapNodeColor = (node: Node<TaskNodeData>) => {
    if (node.data?.isDimmed) return 'hsl(0 0% 32%)';
    return MINIMAP_STATUS_COLORS[node.data?.status ?? 'locked'];
  };
  const minimapNodeStrokeColor = (node: Node<TaskNodeData>) => {
    if (node.id === focusedTaskId.value) return 'var(--color-primary-300)';
    return 'hsl(0 0% 6%)';
  };
</script>
<template>
  <section
    v-if="!isLgAndUp"
    data-testid="task-graph-narrow"
    aria-labelledby="task-graph-narrow-title"
    class="bg-surface-900 border-line mx-auto max-w-md rounded-lg border px-4 py-6 text-center"
  >
    <UIcon
      name="i-mdi-monitor"
      class="text-surface-400 mx-auto mb-3 h-10 w-10"
      aria-hidden="true"
    />
    <h2 id="task-graph-narrow-title" class="text-surface-100 text-base font-semibold">
      {{ t('page.tasks.graph.narrow_title') }}
    </h2>
    <p class="text-surface-400 mt-2 text-sm">
      {{ t('page.tasks.graph.narrow_description', { width: LG_BREAKPOINT_PX }) }}
    </p>
    <UButton
      :to="tradersViewLink"
      color="primary"
      variant="soft"
      size="sm"
      icon="i-mdi-account-group-outline"
      class="mt-4"
      data-testid="task-graph-narrow-traders-link"
    >
      {{ t('page.tasks.graph.narrow_traders_link') }}
    </UButton>
  </section>
  <div v-else-if="!hasNodes" class="py-8 text-center">
    <UIcon name="i-mdi-graph-outline" class="text-surface-400 mx-auto mb-3 h-10 w-10" />
    <p class="text-surface-400 text-sm">{{ t('page.tasks.graph.no_tasks') }}</p>
  </div>
  <div v-else class="relative" @keydown.esc="clearFocus">
    <div
      class="bg-warning-500/10 border-warning-500/30 mb-3 flex items-center gap-2 rounded-lg border px-4 py-2"
    >
      <UIcon name="i-mdi-flask-outline" class="text-warning-400 h-4 w-4 shrink-0" />
      <span class="text-surface-300 text-xs">
        {{ t('page.tasks.graph.alpha_notice') }}
      </span>
      <UButton
        class="ml-auto shrink-0"
        size="xs"
        variant="soft"
        color="neutral"
        data-testid="graph-orientation"
        :aria-pressed="horizontal"
        @click="preferencesStore.taskGraphHorizontal = !horizontal"
      >
        {{ t('page.tasks.graph.horizontal_layout') }}
      </UButton>
    </div>
    <section
      v-if="focusedTaskId"
      id="graph-inspector"
      ref="inspector"
      tabindex="-1"
      aria-labelledby="graph-inspector-title"
      class="focus-visible:ring-primary-500 mb-3 rounded-lg focus-visible:ring-2"
    >
      <div
        class="bg-primary-500/10 border-primary-500/30 mb-3 flex items-center gap-2 rounded-lg border px-4 py-2"
      >
        <UIcon name="i-mdi-target" class="text-primary-400 h-4 w-4 shrink-0" />
        <h3 id="graph-inspector-title" class="text-surface-200 text-sm">
          {{ t('page.tasks.graph.focus_mode_active', { taskName: focusedTaskName }) }}
        </h3>
        <UButton size="xs" variant="soft" color="neutral" class="ml-auto" @click="clearFocus">
          {{ t('common.clear_focus') }}
        </UButton>
        <UButton size="xs" variant="soft" color="neutral" @click="toggleFocusIsolation">
          {{ isolationLabel }}
        </UButton>
        <UButton size="xs" variant="soft" color="primary" @click="onNodeNavigate(focusedTaskId)">
          {{ t('page.tasks.graph.open_list') }}
        </UButton>
      </div>
      <div v-if="selectedTask" class="max-h-96 overflow-y-auto">
        <slot name="inspector" :task="selectedTask" />
      </div>
    </section>
    <div
      ref="graphSurfaceRef"
      tabindex="0"
      class="bg-surface-900 focus-visible:ring-primary-500 border-line relative rounded-lg border focus:outline-none focus-visible:ring-2"
      :style="graphContainerStyle"
      @pointerdown="focusGraphSurface"
    >
      <VueFlow
        id="task-graph"
        :nodes="layoutNodes"
        :edges="visibleEdges"
        :fit-view-on-init="true"
        :nodes-draggable="false"
        :nodes-connectable="false"
        :edges-updatable="false"
        :min-zoom="0.05"
        :max-zoom="4"
        :default-edge-options="{
          type: 'smoothstep',
          animated: false,
        }"
        class="h-full w-full"
      >
        <template #node-taskNode="{ data }">
          <TaskGraphNode
            :data="data"
            :horizontal="horizontal"
            @focus="onNodeFocus"
            @navigate="onNodeNavigate"
          />
        </template>
        <Controls position="bottom-right" :show-interactive="false" />
        <MiniMap
          position="top-left"
          class="task-graph-minimap"
          :node-color="minimapNodeColor"
          :node-stroke-color="minimapNodeStrokeColor"
          :node-stroke-width="1"
          :mask-color="'hsl(0 0% 1% / 0.74)'"
          :mask-stroke-color="'var(--color-primary-400)'"
          :mask-stroke-width="2.5"
          :mask-border-radius="6"
          :height="140"
          :width="220"
        />
      </VueFlow>
      <div
        class="border-line-subtle absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-md border bg-black/40 px-2.5 py-1.5 backdrop-blur-sm"
      >
        <UIcon :name="direction.icon" class="text-surface-400 h-3.5 w-3.5" />
        <span class="text-surface-400 text-[10px] font-medium tracking-wide">
          {{ direction.label }}
        </span>
      </div>
      <div
        class="bg-surface-900/90 border-line absolute top-12 right-3 z-10 w-52 rounded-lg border px-3 py-2"
      >
        <span
          class="text-surface-400 mb-2 block text-[10px] font-semibold tracking-wider uppercase"
        >
          {{ t('page.tasks.graph.keyboard_controls_title') }}
        </span>
        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <div class="text-surface-200 flex items-center gap-1 text-[10px] font-medium">
              <kbd class="bg-surface-800 border-line rounded border px-1.5 py-0.5">WASD</kbd>
              <span>/</span>
              <kbd class="bg-surface-800 border-line rounded border px-1.5 py-0.5">↑↓←→</kbd>
            </div>
            <span class="text-surface-400 text-[10px]">
              {{ t('page.tasks.graph.keyboard_pan') }}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <div class="text-surface-200 flex items-center gap-1 text-[10px] font-medium">
              <kbd class="bg-surface-800 border-line rounded border px-1.5 py-0.5">Q/E</kbd>
            </div>
            <span class="text-surface-400 text-[10px]">
              {{ t('page.tasks.graph.keyboard_zoom') }}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <div class="text-surface-200 flex items-center gap-1 text-[10px] font-medium">
              <kbd class="bg-surface-800 border-line rounded border px-1.5 py-0.5">R</kbd>
            </div>
            <span class="text-surface-400 text-[10px]">
              {{ t('page.tasks.graph.keyboard_reset') }}
            </span>
          </div>
        </div>
      </div>
      <div
        class="bg-surface-900/90 border-line absolute bottom-4 left-4 z-10 rounded-lg border px-3 py-2"
      >
        <span
          class="text-surface-400 mb-1.5 block text-[10px] font-semibold tracking-wider uppercase"
        >
          {{ t('page.tasks.graph.legend') }}
        </span>
        <div class="flex flex-col gap-1">
          <div v-for="item in legendItems" :key="item.label" class="flex items-center gap-1.5">
            <span class="h-2.5 w-2.5 rounded-full" :class="item.colorClass" />
            <span class="text-surface-300 text-[11px]">{{ item.label }}</span>
          </div>
        </div>
      </div>
    </div>
    <div
      ref="resizeHandleRef"
      role="separator"
      aria-orientation="horizontal"
      :aria-label="t('page.tasks.graph.resize_handle')"
      :aria-valuemin="graphHeightMin"
      :aria-valuemax="graphHeightMax"
      :aria-valuenow="graphHeight"
      tabindex="0"
      class="bg-surface-900/60 border-surface-700 text-surface-400 hover:text-surface-200 focus-visible:ring-primary-500 focus-visible:ring-offset-surface-900 mt-3 flex h-8 w-full cursor-row-resize touch-none items-center justify-center rounded-md border transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
      :class="{ 'ring-primary-500 text-surface-200 ring-1': isResizing }"
      @pointerdown="startResize"
      @keydown="onResizeKeydown"
    >
      <UIcon name="i-mdi-drag-horizontal-variant" class="h-4 w-4" />
    </div>
  </div>
</template>
