import SidebarToggle from "./SidebarToggle";
import { Glass } from "glisse";
import { AnimatePresence, cubicBezier, motion } from "framer-motion";

import {
  ArrowLeft,
  Circle,
  Orbit,
  Link2,
  Maximize2,
  Minus,
  Network,
  Plus,
  Waypoints,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type CSSProperties,
} from "react";
import GraphNodeMenu, { type NodeMenuHandle } from "./GraphNodeMenu";
import type { EntitySummary, EntityType, GraphData, GraphNode } from "./api";
import Dropdown from "./Dropdown";
import CommandButton from "./CommandButton";
import {
  degreeById, degreeScale, graphDistances, HOVER_SCALE, isDenseGraph, layoutGlobalConcentric,
  layoutLocalSectors, layoutTypeClusters, NODE_HALF_HEIGHT, nodeRadius, restoreClusterPositions, separateGraphNodes,
} from "./graphLayout";
import { displayTypeName, translate, type Language } from "./i18n";
import { GraphScene } from "./graphScene";
import { useMotionPreferences } from "./MotionPreferences";

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 5;
const cameraEase = cubicBezier(.22, 1, .36, 1);
const clampZoom = (value: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
type Point = { x: number; y: number };
type DragLayout = { graph: GraphData; positions: Record<string, Point> };
type Camera = { center: Point | null; zoom: number };
type LayoutMode = "cluster" | "concentric";
const EMPTY_TYPES: string[] = [];
const EMPTY_POSITIONS: Record<string, Point> = {};

export default function GraphView({
  graph,
  language,
  types,
  entities,
  selectedIds,
  relatedEntityId,
  lockedCenter,
  onFilterChange,
  onRelatedGraph,
  onShowFullGraph,
  sidebarOpen,
  onToggleSidebar,
  motionEnabled,
  writable,
  onSelect,
  onDelete,
  onError,
}: {
  graph: GraphData;
  language: Language;
  types: EntityType[];
  entities: EntitySummary[];
  selectedIds: string[];
  relatedEntityId: string;
  lockedCenter: boolean;
  onFilterChange: (ids: string[]) => void;
  onRelatedGraph: (id: string) => void;
  onShowFullGraph: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  motionEnabled: boolean;
  writable: boolean;
  onSelect: (entityId: string) => void;
  onDelete: (entityId: string, name: string) => void;
  onError: (message: string) => void;
}) {
  const { active } = useMotionPreferences();
  const t = (key: string) => translate(language, key);
  const percent = useMemo(() => new Intl.NumberFormat(language === "en" ? "en" : "zh-CN", {
    style: "percent",
  }), [language]);
  const plural = (count: number, singular: string) => `${count} ${singular}${count === 1 ? "" : "s"}`;
  const typeNames = useMemo(
    () => new Map(types.map((type) => [type.id, displayTypeName(language, type)])),
    [types, language],
  );
  const [clusterLayout, setClusterLayout] = useState<DragLayout | null>(null);
  const [temporaryLayout, setTemporaryLayout] = useState<(DragLayout & { centerId: string; mode: LayoutMode }) | null>(null);
  const [layoutPreference, setLayoutPreference] = useState<{ centerId: string; mode: LayoutMode }>({ centerId: relatedEntityId, mode: relatedEntityId ? "concentric" : "cluster" });
  const layoutMode = layoutPreference.centerId === relatedEntityId ? layoutPreference.mode : relatedEntityId ? "concentric" : "cluster";
  const globalCluster = layoutMode === "cluster" && !relatedEntityId;
  const activeLayout = globalCluster ? clusterLayout
    : temporaryLayout?.centerId === relatedEntityId && temporaryLayout.mode === layoutMode ? temporaryLayout : null;
  // A refreshed graph already contains the persisted drag and may have a new coordinate basis.
  const positions = activeLayout?.graph === graph ? activeLayout.positions : EMPTY_POSITIONS;
  const camera = useRef<Camera>({ center: null, zoom: 1 });
  const cameraTarget = useRef<Camera | null>(null);
  const world = useRef<HTMLDivElement>(null);
  const zoomOutput = useRef<HTMLOutputElement>(null);
  const zoomControls = useRef<HTMLDivElement>(null);
  const zoomOut = useRef<HTMLButtonElement>(null);
  const zoomIn = useRef<HTMLButtonElement>(null);
  const [scene] = useState(() => new GraphScene());
  const nextNodeDuration = useRef(0);
  const lastCameraFrame = useRef(0);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const fittedViewport = useRef<{ size: typeof viewport; layout: GraphNode[] } | null>(null);
  const [centeredNodeId, setCenteredNodeId] = useState("");
  const [focusPositions, setFocusPositions] = useState<Record<string, Point>>({});
  const menu = useRef<NodeMenuHandle>(null);
  const [filterQuery, setFilterQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [hopValue, setHopValue] = useState<{ centerId: string; text: string; distance: number } | null>(null);
  const [typeSelection, setTypeSelection] = useState({ centerId: relatedEntityId, ids: EMPTY_TYPES });
  const typeFilters = typeSelection.centerId === relatedEntityId ? typeSelection.ids : EMPTY_TYPES;
  const panStart = useRef<{ x: number; y: number; center: Point; scale: number } | null>(null);
  const drag = useRef<{
    id: string;
    x: number;
    y: number;
    worldX: number;
    worldY: number;
    scale: number;
    point?: Point;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef("");
  const clickTimer = useRef<number | undefined>(undefined);
  const dragHoldTimer = useRef<number | undefined>(undefined);
  const previousLayout = useRef<GraphNode[] | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [resetGraph, setResetGraph] = useState<GraphData | null>(null);
  const restoreLayout = resetGraph !== graph;
  const hopInputId = useId();
  const degrees = useMemo(() => degreeById(graph.nodes, graph.edges), [graph.nodes, graph.edges]);
  // Keep the coordinate basis for stored manual positions and transitions between layouts.
  const WIDTH = Math.max(1400, Math.ceil(Math.sqrt(graph.nodes.length)) * 500);
  const HEIGHT = WIDTH;
  const initialNodes = useMemo(() => {
    const normalize = (nodes: GraphNode[], anchored: boolean) => {
      if (!nodes.length) return nodes;
      const middleX = anchored ? 0 : (Math.min(...nodes.map(({ x }) => x)) + Math.max(...nodes.map(({ x }) => x))) / 2;
      const middleY = anchored ? 0 : (Math.min(...nodes.map(({ y }) => y)) + Math.max(...nodes.map(({ y }) => y))) / 2;
      return nodes.map((node) => ({ ...node,
        x: .5 + (node.x - middleX) / WIDTH,
        y: .5 + (node.y - middleY) / HEIGHT,
      }));
    };
    if (layoutMode === "concentric") {
      return normalize(relatedEntityId
        ? layoutLocalSectors(graph.nodes, graph.edges, relatedEntityId, degrees)
        : layoutGlobalConcentric(graph.nodes, graph.edges, degrees), Boolean(relatedEntityId));
    }
    const clustered = normalize(layoutTypeClusters(graph.nodes, graph.edges, degrees), false);
    return restoreLayout && !relatedEntityId
      ? restoreClusterPositions(clustered, graph.nodes, WIDTH, HEIGHT, degrees) : clustered;
  }, [WIDTH, HEIGHT, degrees, graph.nodes, graph.edges, relatedEntityId, layoutMode, restoreLayout]);
  const viewScale = Math.min(1, viewport.width / 760, viewport.height / 560,
    viewport.height / (Math.sqrt(Math.max(1, graph.nodes.length)) * 100));
  const defaultCenter = useMemo(() => ({ x: WIDTH / 2, y: HEIGHT / 2 }), [WIDTH, HEIGHT]);

  const updateCamera = (next: Camera, panOnly = false) => {
    camera.current = next;
    scene.setCamera(next.center ?? defaultCenter, viewScale * next.zoom, viewport.width, viewport.height, viewScale * MAX_ZOOM);
    if (panOnly) return;
    const value = percent.format(next.zoom);
    // Replacing <output>'s children on every frame can invalidate selectors
    // on the entire workspace. Keep the existing text node and update its data.
    const text = zoomOutput.current?.firstChild;
    if (text && text.nodeValue !== value) text.nodeValue = value;
    const title = t("缩放比例") + " " + value;
    if (zoomControls.current && zoomControls.current.title !== title) zoomControls.current.title = title;
    const targetZoom = cameraTarget.current?.zoom ?? next.zoom;
    const atMin = !visibleNodeIds.size || targetZoom <= MIN_ZOOM;
    const atMax = !visibleNodeIds.size || targetZoom >= MAX_ZOOM;
    if (zoomOut.current && zoomOut.current.disabled !== atMin) zoomOut.current.disabled = atMin;
    if (zoomIn.current && zoomIn.current.disabled !== atMax) zoomIn.current.disabled = atMax;
  };

  const stopCameraAnimation = () => {
    scene.setCameraAnimation(null);
    cameraTarget.current = null;
    lastCameraFrame.current = 0;
  };

  const animateCamera = (target: Camera, duration = 0.26, pointerOffset?: Point) => {
    fittedViewport.current = null;
    const start = camera.current;
    const startCenter = start.center ?? defaultCenter;
    const endCenter = target.center ?? defaultCenter;
    if (!motionEnabled || duration === 0 ||
      (start.zoom === target.zoom && startCenter.x === endCenter.x && startCenter.y === endCenter.y)) {
      stopCameraAnimation();
      updateCamera(target);
      return;
    }
    // A burst of wheel events can arrive between two paints. Retarget from
    // the last painted frame so the interpolation keeps moving every frame.
    const since = (pointerOffset && lastCameraFrame.current) || performance.now();
    lastCameraFrame.current = since;
    cameraTarget.current = target;
    scene.setCameraAnimation(now => {
      const elapsed = (now - since) / (duration * 1000);
      if (elapsed >= 1) {
        stopCameraAnimation();
        updateCamera(target);
        return;
      }
      lastCameraFrame.current = Math.max(since, now);
      const progress = cameraEase(Math.max(0, elapsed));
      const zoom = start.zoom + (target.zoom - start.zoom) * progress;
      // Keep the same world point under the pointer at every intermediate scale.
      const delta = pointerOffset ? (1 / start.zoom - 1 / zoom) / viewScale : 0;
      const center = pointerOffset
        ? { x: startCenter.x + pointerOffset.x * delta, y: startCenter.y + pointerOffset.y * delta }
        : {
          x: startCenter.x + (endCenter.x - startCenter.x) * progress,
          y: startCenter.y + (endCenter.y - startCenter.y) * progress,
        };
      updateCamera({ center, zoom });
    });
  };

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      setViewport((current) => current.width === width && current.height === height
        ? current : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const baseNodes = useMemo(
    () => initialNodes.map((node) => ({ ...node, ...positions[node.id] })),
    [initialNodes, positions],
  );
  const nodes = useMemo(
    () => baseNodes.map((node) => ({ ...node, ...focusPositions[node.id] })),
    [baseNodes, focusPositions],
  );
  const edgeSlots = useMemo(() => {
    const groups = new Map<string, GraphData["edges"]>();
    for (const edge of graph.edges) {
      const key = JSON.stringify([edge.source_id, edge.target_id].sort());
      const group = groups.get(key) ?? [];
      group.push(edge);
      groups.set(key, group);
    }
    return [...groups.values()].flatMap((group) => group.map((edge, index) => {
      const characters = Array.from(edge.label);
      const label = characters.length > 18 ? characters.slice(0, 17).join("") + "\u2026" : edge.label;
      const labelWidth = Array.from(label).reduce((width, character) => width + (character.charCodeAt(0) <= 255 ? 6.8 : 11), 14);
      return { edge, index, count: group.length, label, labelWidth };
    }));
  }, [graph.edges]);
  const localDistances = useMemo(
    () => relatedEntityId ? graphDistances(graph.edges, relatedEntityId) : null,
    [graph.edges, relatedEntityId],
  );
  const maxHops = useMemo(() => {
    let max = 0;
    for (const distance of localDistances?.values() ?? []) max = Math.max(max, distance);
    return max;
  }, [localDistances]);
  const defaultHops = Math.min(1, maxHops);
  const currentHop = hopValue?.centerId === relatedEntityId ? hopValue : null;
  const hops = Math.min(currentHop?.distance ?? defaultHops, maxHops);
  const hopInput = currentHop?.text ?? String(defaultHops);
  const centerEntity = entities.find(({ id }) => id === relatedEntityId) ??
    initialNodes.find(({ id }) => id === relatedEntityId);
  const visibleNodeIds = useMemo(() => {
    const selected = new Set(selectedIds);
    const typeIds = new Set(typeFilters);
    const visible = new Set(selectedIds);
    if (!localDistances) {
      for (const edge of graph.edges) {
        if (selected.has(edge.source_id)) visible.add(edge.target_id);
        if (selected.has(edge.target_id)) visible.add(edge.source_id);
      }
    }
    return new Set(initialNodes.filter((node) =>
      (localDistances
        ? (localDistances.get(node.id) ?? Infinity) <= hops
        : !selected.size || visible.has(node.id)) &&
      (!typeIds.size || typeIds.has(node.type_id)),
    ).map(({ id }) => id));
  }, [graph.edges, hops, initialNodes, localDistances, selectedIds, typeFilters]);
  const visibleGraph = useMemo(() => {
    const selected = new Set(selectedIds);
    return {
      nodes: nodes.filter(({ id }) => visibleNodeIds.has(id)),
      edges: edgeSlots.filter(({ edge }) =>
        visibleNodeIds.has(edge.source_id) && visibleNodeIds.has(edge.target_id) &&
        (!localDistances || hops !== 0) &&
        (localDistances || !selected.size || selected.has(edge.source_id) || selected.has(edge.target_id))),
    };
  }, [edgeSlots, hops, localDistances, nodes, selectedIds, visibleNodeIds]);
  const searchQuery = filterQuery.trim().toLocaleLowerCase();
  const filterOptions = filterOpen ? entities.filter((entity) =>
    !selectedIds.includes(entity.id) &&
    (!searchQuery || (entity.name + " " + entity.summary).toLocaleLowerCase().includes(searchQuery)),
  ) : [];
  const searchMatches = new Set(filterOpen && searchQuery ? filterOptions.map(({ id }) => id) : []);

  const hasViewport = viewScale > 0;
  // A single search result also shows just one entry and its neighbors.
  const showLocalLabels = Boolean(relatedEntityId) || selectedIds.length === 1;
  const entityColors = useMemo(() => {
    // Invalid imported colors must not throw in CanvasGradient.addColorStop.
    const colors = new Map<string, string>();
    const pen = document.createElement("canvas").getContext("2d");
    for (const { id, color } of [...graph.nodes, ...entities]) {
      if (!pen || /^#[\da-f]{6}$/i.test(color)) colors.set(id, color);
      else {
        pen.fillStyle = "#7c3aed";
        pen.fillStyle = color;
        colors.set(id, pen.fillStyle);
      }
    }
    return colors;
  }, [graph.nodes, entities]);
  const sceneNodes = useMemo(() => visibleGraph.nodes.map((node) => ({
    id: node.id, x: node.x * WIDTH, y: node.y * HEIGHT, color: entityColors.get(node.id) ?? node.color,
    name: node.name, type: typeNames.get(node.type_id) ?? translate(language, "词条"),
    radius: nodeRadius(node.name) * degreeScale(degrees.get(node.id) ?? 0),
  })), [visibleGraph.nodes, WIDTH, HEIGHT, degrees, entityColors, typeNames, language]);
  const sceneEdges = useMemo(() => visibleGraph.edges.map(({ edge, index, count, label, labelWidth }) => ({
    sourceId: edge.source_id, targetId: edge.target_id, index, count, label, labelWidth,
  })), [visibleGraph.edges]);

  useLayoutEffect(() => {
    if (!world.current || !hasViewport) {
      scene.dispose();
      return;
    }
    const switching = previousLayout.current !== null && previousLayout.current !== initialNodes;
    previousLayout.current = initialNodes;
    const duration = switching ? 520 : nextNodeDuration.current;
    nextNodeDuration.current = 0;
    scene.attach(world.current, sceneNodes, sceneEdges, WIDTH, showLocalLabels, motionEnabled ? duration : 0, switching);
  }, [scene, sceneNodes, sceneEdges, hasViewport, initialNodes, showLocalLabels, motionEnabled, WIDTH]);
  useLayoutEffect(() => { scene.setCentered(centeredNodeId); }, [scene, centeredNodeId]);
  useLayoutEffect(() => stopCameraAnimation, [viewport, viewScale, defaultCenter, motionEnabled, language]);
  useLayoutEffect(() => { updateCamera(camera.current); });
  useLayoutEffect(() => () => scene.dispose(), [scene]);

  useEffect(
    () => () => {
      window.clearTimeout(clickTimer.current);
      window.clearTimeout(dragHoldTimer.current);
    },
    [],
  );

  useEffect(() => {
    const element = canvas.current;
    if (!element || !visibleNodeIds.size || !viewScale) return;
    // Re-measure with ResizeObserver's viewport updates, not on every wheel tick.
    const bounds = element.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const zoomFromWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.height : 1;
      const factor = Math.exp(-event.deltaY * unit * 0.0012);
      if (panStart.current || drag.current || !Number.isFinite(event.deltaY)) return;
      const offsetX = ((event.clientX - bounds.left) / bounds.width - 0.5) * viewport.width;
      const offsetY = ((event.clientY - bounds.top) / bounds.height - 0.5) * viewport.height;
      const current = camera.current;
      const previousTarget = cameraTarget.current?.zoom ?? current.zoom;
      const next = clampZoom(previousTarget * factor);
      if (next === previousTarget) return;
      const origin = current.center ?? defaultCenter;
      const delta = (1 / current.zoom - 1 / next) / viewScale;
      animateCamera({ zoom: next, center: { x: origin.x + offsetX * delta, y: origin.y + offsetY * delta } },
        0.22, { x: offsetX, y: offsetY });
    };
    element.addEventListener("wheel", zoomFromWheel, { passive: false });
    return () => element.removeEventListener("wheel", zoomFromWheel);
  }, [defaultCenter, viewport, viewScale, motionEnabled, language, visibleNodeIds]);

  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (!visibleNodeIds.size || event.button !== 0 || (event.target as Element).closest(".graph-node-glass, button, input")) return;
    const worldScale = viewScale * camera.current.zoom;
    if (!worldScale) return;
    stopCameraAnimation();
    panStart.current = {
      x: event.clientX,
      y: event.clientY,
      center: camera.current.center ?? defaultCenter,
      scale: worldScale,
    };
    event.currentTarget.classList.add("is-panning");
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const movePan = (event: PointerEvent<HTMLDivElement>) => {
    const start = panStart.current;
    if (!start) return;
    fittedViewport.current = null;
    updateCamera({
      ...camera.current,
      center: {
        x: start.center.x - (event.clientX - start.x) / start.scale,
        y: start.center.y - (event.clientY - start.y) / start.scale,
      },
    }, true);
  };

  const finishPan = () => {
    if (!panStart.current) return;
    panStart.current = null;
    canvas.current?.classList.remove("is-panning");
  };

  const moveNode = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    if (
      !current.moved &&
      Math.hypot(event.clientX - current.x, event.clientY - current.y) < 4
    )
      return;
    if (!current.moved) {
      current.moved = true;
      fittedViewport.current = null;
      resetFocus();
      scene.startDrag(current.id);
    }
    window.clearTimeout(dragHoldTimer.current);
    const point = {
      x: current.worldX + (event.clientX - current.x) / current.scale / WIDTH,
      y: current.worldY + (event.clientY - current.y) / current.scale / HEIGHT,
    };
    current.point = point;
    scene.moveNode({ x: point.x * WIDTH, y: point.y * HEIGHT });
    dragHoldTimer.current = window.setTimeout(
      () => resolveDragAvoidance(current.id),
      500,
    );
  };

  const finishDrag = () => {
    window.clearTimeout(dragHoldTimer.current);
    if (drag.current?.moved) {
      scene.finishDrag();
      suppressClick.current = drag.current.id;
      resolveDragAvoidance(drag.current.id);
    }
    drag.current = null;
  };

  const resolveDragAvoidance = (anchorId: string) => {
    if (!writable) return;
    const currentNodes = baseNodes.map((node) =>
      node.id === anchorId && drag.current?.point ? { ...node, ...drag.current.point } : node,
    );
    const byId = new Map(currentNodes.map((node) => [node.id, node]));
    const anchor = byId.get(anchorId);
    if (!anchor) return;
    const ordered = [anchor, ...currentNodes.filter(({ id }) => id !== anchorId)];
    const targets = Object.fromEntries(
      separateGraphNodes(ordered, WIDTH, HEIGHT, degrees)
        .filter(({ id, x, y }) => id === anchorId ||
          Math.abs(x - byId.get(id)!.x) > 1e-9 || Math.abs(y - byId.get(id)!.y) > 1e-9)
        .map(({ id, x, y }) => [id, { x, y }]),
    );
    const entries = Object.entries(targets);
    if (!entries.length) return;
    nextNodeDuration.current = 280;
    // The database has a single position per entity, in global cluster space.
    const nextLayout = { graph, positions: { ...positions, ...targets } };
    if (globalCluster) {
      setClusterLayout(nextLayout);
      void window.pywebview?.api
        .save_graph_layout(targets)
        .catch((reason: Error) => onError(reason.message));
    } else {
      setTemporaryLayout({ ...nextLayout, centerId: relatedEntityId, mode: layoutMode });
    }
  };

  const focusNode = (node: GraphNode) => {
    fittedViewport.current = null;
    const nextId = centeredNodeId === node.id ? "" : node.id;
    const targets: Record<string, Point> = {};
    if (nextId) {
      const center = camera.current.center ?? defaultCenter;
      targets[nextId] = { x: center.x / WIDTH, y: center.y / HEIGHT };
      const visibleIds = new Set(visibleGraph.nodes.map((item) => item.id));
      const others = baseNodes.filter(({ id }) => id !== nextId && visibleIds.has(id));
      for (const { id, x, y } of separateGraphNodes([{ ...node, ...targets[nextId] }, ...others], WIDTH, HEIGHT, degrees)) {
        targets[id] = { x, y };
      }
    }
    setCenteredNodeId(nextId);
    nextNodeDuration.current = 390;
    setFocusPositions(targets);
  };

  const resetFocus = () => {
    window.clearTimeout(clickTimer.current);
    setCenteredNodeId("");
    setFocusPositions((current) => Object.keys(current).length ? {} : current);
  };

  const switchLayout = (mode: LayoutMode) => {
    if (layoutMode === mode && !Object.keys(positions).length &&
        !(restoreLayout && globalCluster && graph.nodes.some(node => node.position_saved))) return;
    resetFocus();
    setTemporaryLayout(null);
    if (!relatedEntityId) {
      setResetGraph(graph);
      setClusterLayout(null);
    }
    if (layoutMode === mode) lastFitScope.current = null;
    setLayoutPreference({ centerId: relatedEntityId, mode });
  };

  const handleNodeClick = (node: GraphNode) => {
    if (suppressClick.current === node.id) {
      suppressClick.current = "";
      return;
    }
    window.clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(() => focusNode(node), 230);
  };

  const openNode = (nodeId: string) => {
    resetFocus();
    setFilterOpen(false);
    onRelatedGraph(nodeId);
  };

  const zoomBy = (amount: number) => {
    const target = cameraTarget.current ?? camera.current;
    animateCamera({ ...target, zoom: clampZoom(target.zoom + amount) });
  };

  const fit = (smooth = true) => {
    if (!visibleNodeIds.size || !viewScale) return;
    if (centeredNodeId) resetFocus();
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const node of baseNodes) {
      if (!visibleNodeIds.has(node.id)) continue;
      const radius = nodeRadius(node.name) * degreeScale(degrees.get(node.id) ?? 0) * HOVER_SCALE + 18;
      const halfHeight = NODE_HALF_HEIGHT * HOVER_SCALE + 18;
      left = Math.min(left, node.x * WIDTH - radius);
      right = Math.max(right, node.x * WIDTH + radius);
      top = Math.min(top, node.y * HEIGHT - halfHeight);
      bottom = Math.max(bottom, node.y * HEIGHT + halfHeight);
    }
    const fitScale = Math.min(viewport.width / (right - left), viewport.height / (bottom - top));
    const target = {
      center: { x: (left + right) / 2, y: (top + bottom) / 2 },
      zoom: clampZoom(fitScale / viewScale),
    };
    animateCamera(target, smooth ? 0.26 : 0);
    fittedViewport.current = { size: viewport, layout: initialNodes };
  };

  const fitScope = useMemo(() => JSON.stringify([layoutMode, relatedEntityId, [...visibleNodeIds].sort()]),
    [layoutMode, relatedEntityId, visibleNodeIds]);
  const lastFitScope = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!viewScale) return;
    if (lastFitScope.current === fitScope) {
      // A refresh can change positions without changing any visible IDs.
      const fitted = fittedViewport.current;
      if (fitted && (fitted.size !== viewport || fitted.layout !== initialNodes)) fit(false);
      return;
    }
    if (!visibleNodeIds.size) {
      stopCameraAnimation();
      if (lastFitScope.current !== null) lastFitScope.current = fitScope;
      return;
    }
    const smooth = lastFitScope.current !== null;
    lastFitScope.current = fitScope;
    fit(smooth);
  });

  const changeHops = (distance: number) => {
    const next = Math.max(0, Math.min(distance, maxHops));
    setHopValue({ centerId: relatedEntityId, text: String(next), distance: next });
  };

  const nodeCount = visibleGraph.nodes.length;
  const edgeCount = visibleGraph.edges.length;
  const dense = isDenseGraph(nodeCount, edgeCount);
  const Presence = dense ? Fragment : AnimatePresence;
  const Card = dense ? "div" : motion.div;
  const nodesText = language === "en" ? plural(nodeCount, "node") : `${nodeCount} 实体`;
  const edgesText = language === "en" ? plural(edgeCount, "relationship") : `${edgeCount} 关系`;
  const stats = `${nodesText} · ${edgesText}`;
  const title = relatedEntityId
    ? `${centerEntity?.name ?? t("词条")} · ${t("局部图谱")}`
    : t("关系网");
  const changeFilters = (ids: string[]) => {
    resetFocus();
    onFilterChange(ids);
  };

  const selectFilter = (id: string) => {
    changeFilters([...selectedIds, id]);
    setFilterQuery("");
  };

  const openNodeMenu = (trigger: HTMLButtonElement, node: GraphNode) => {
    window.clearTimeout(clickTimer.current);
    stopCameraAnimation();
    menu.current?.open(node, trigger);
  };

  return (
    <div className="graph-page">
      <header className="graph-toolbar" data-local={Boolean(relatedEntityId)} data-searching={filterOpen && !lockedCenter}>
        <Glass className="optical-surface optical-toolbar" aria-hidden="true" />
        <div className="graph-scope">
          <div className="graph-heading">
            <SidebarToggle language={language} open={sidebarOpen} onToggle={onToggleSidebar} />
            {centerEntity && <span className="entity-dot" style={{ background: centerEntity.color }} />}
            <h1 title={title}>
              {relatedEntityId ? (
                <>
                  {centerEntity?.name ?? t("词条")}
                  <span className="graph-heading-mode"> · {t("局部图谱")}</span>
                </>
              ) : title}
            </h1>
            {relatedEntityId && (
              <button type="button" className="graph-control graph-full-button"
                title={t("返回完整图谱")} aria-label={t("返回完整图谱")}
                onClick={() => {
                  resetFocus();
                  setHopValue(null);
                  setTypeSelection({ centerId: "", ids: EMPTY_TYPES });
                  setFilterQuery("");
                  setFilterOpen(false);
                  onShowFullGraph();
                }}>
                <ArrowLeft size={14} />
                <span>{t("返回完整图谱")}</span>
              </button>
            )}
          </div>

          <div className="graph-stats" title={stats} aria-label={stats} role="group">
            <span className="graph-stats-text" aria-hidden="true">
              <span>{nodesText}</span><span> · </span><span>{edgesText}</span>
            </span>
            <span className="graph-stats-icons" aria-hidden="true">
              <Circle size={10} /> {nodeCount}
              <Link2 size={12} /> {edgeCount}
            </span>
          </div>
        </div>

        <div className="graph-toolbar-actions">
          <div className="graph-types graph-tool-group">
            <Dropdown multiple label={t("按词条类型筛选")} placeholder={t("全部类型")} revealMotion={active.menus}
              clearLabel={t("清除类型筛选")}
              value={typeFilters}
              options={types.map((type) => ({ value: type.id, label: displayTypeName(language, type) }))}
              onChange={(ids) => setTypeSelection({ centerId: relatedEntityId, ids })}
            />
            {!lockedCenter && (
              <CommandButton label={t("筛选关系网词条")} placeholder={t("搜索实体…")}
                open={filterOpen} query={filterQuery} active={selectedIds.length > 0} motionEnabled={active.menus}
                closeLabel={t("关闭")}
                onOpenChange={setFilterOpen} onQueryChange={setFilterQuery}
                onSubmit={() => { if (filterOptions[0]) selectFilter(filterOptions[0].id); }}>
                {selectedIds.length > 0 && (
                  <div className="graph-filter-chips">
                    {entities.filter(({ id }) => selectedIds.includes(id)).map((entity) => {
                      const removeLabel = t("移除 {name} 筛选").replace("{name}", () => entity.name);
                      return (
                        <span className="graph-filter-chip" key={entity.id}>
                          <span>{entity.name}</span>
                          <button type="button" title={removeLabel} aria-label={removeLabel}
                            onClick={() => changeFilters(selectedIds.filter((id) => id !== entity.id))}>
                            <X size={11} />
                          </button>
                        </span>
                      );
                    })}
                    <button type="button" className="graph-filter-clear"
                      title={t("清除全部筛选")} aria-label={t("清除全部筛选")} onClick={() => changeFilters([])}>
                      <X size={13} />
                    </button>
                  </div>
                )}
                {filterOptions.slice(0, 8).map((entity) => (
                  <button type="button" className="graph-filter-result" key={entity.id} title={entity.name} onClick={() => selectFilter(entity.id)}>
                    <span className="entity-dot" style={{ background: entity.color }} />
                    <span>{entity.name}</span>
                  </button>
                ))}
                {!filterOptions.length && <p role="status">{t("没有匹配的词条")}</p>}
              </CommandButton>
            )}
          </div>

          <div className="graph-layout-toggle graph-tool-group" role="group" aria-label={t("布局")} data-layout={layoutMode}>
            <span className="graph-layout-thumb" aria-hidden="true" />
            <button type="button" className="graph-layout-button"
              title={t("类型聚类布局")} aria-label={t("聚类")} aria-pressed={layoutMode === "cluster"}
              onClick={() => switchLayout("cluster")}>
              <Waypoints size={14} aria-hidden="true" />
              <span>{t("聚类")}</span>
            </button>
            <button type="button" className="graph-layout-button"
              title={t("同心圆布局")} aria-label={t("同心")} aria-pressed={layoutMode === "concentric"}
              onClick={() => switchLayout("concentric")}>
              <Orbit size={14} aria-hidden="true" />
              <span>{t("同心")}</span>
            </button>
          </div>

          {relatedEntityId && (
            <div className="graph-local-controls graph-tool-group">
              <label className="graph-hop-label" htmlFor={hopInputId}>{t("跳数")}</label>
              <div className="graph-hop-control graph-control">
                <button type="button" title={t("减少跳数")} aria-label={t("减少跳数")}
                  disabled={hops === 0} onClick={() => changeHops(hops - 1)}>
                  <Minus size={13} />
                </button>
                <input id={hopInputId} type="number" min={0} max={maxHops} step={1} value={hopInput}
                  aria-invalid={Boolean(hopInput) && !/^\d+$/.test(hopInput)}
                  onChange={(event) => {
                    const text = event.target.value;
                    setHopValue({
                      centerId: relatedEntityId,
                      text,
                      distance: /^\d+$/.test(text) ? Math.min(Number(text), maxHops) : hops,
                    });
                  }}
                  onBlur={() => changeHops(hops)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      changeHops(hops);
                    }
                  }}
                />
                <button type="button" title={t("增加跳数")} aria-label={t("增加跳数")}
                  disabled={hops === maxHops} onClick={() => changeHops(hops + 1)}>
                  <Plus size={13} />
                </button>
              </div>
              <button type="button" className="graph-control graph-hop-max"
                aria-pressed={hops === maxHops}
                title={t("全部连通")} onClick={() => changeHops(maxHops)}>
                {t("最大")} ({maxHops})
              </button>
            </div>
          )}

          <div className="graph-zoom-controls graph-tool-group" role="group" aria-label={t("缩放比例")} ref={zoomControls}>
            <button type="button" className="graph-control graph-icon-button"
              title={t("缩小")} aria-label={t("缩小")} ref={zoomOut}
              onClick={() => zoomBy(-0.12)}>
              <ZoomOut size={15} />
            </button>
            <button type="button" className="graph-zoom-reset"
              disabled={!visibleNodeIds.size}
              title={t("重置缩放比例")} aria-label={t("重置缩放比例")} onClick={() => animateCamera({ ...camera.current, zoom: 1 })}>
              <output ref={zoomOutput} className="graph-zoom-level" aria-label={t("缩放比例")} aria-live="off">
                {percent.format(1)}
              </output>
            </button>
            <button type="button" className="graph-control graph-icon-button"
              title={t("放大")} aria-label={t("放大")} ref={zoomIn}
              onClick={() => zoomBy(0.12)}>
              <ZoomIn size={15} />
            </button>
            <button type="button" className="graph-control graph-icon-button"
              title={t("适配视图")} aria-label={t("适配视图")}
              disabled={!visibleNodeIds.size} onClick={() => fit()}>
              <Maximize2 size={15} />
            </button>
          </div>
        </div>
      </header>
      <div className="graph-canvas-wrap" ref={canvas}
        onPointerDown={startPan}
        onPointerMove={(event) => { movePan(event); moveNode(event); }}
        onPointerUp={() => { finishPan(); finishDrag(); }}
        onLostPointerCapture={() => { finishPan(); finishDrag(); }}
        onPointerCancel={() => { finishPan(); finishDrag(); }}>
        {visibleGraph.nodes.length && hasViewport ? (
          <div className="graph-viewport" ref={world}>
          <div className="graph-canvas" aria-hidden="true" />
          <div className="graph-node-layer" data-dense={dense} role="group"
            style={{ width: WIDTH, height: HEIGHT }}
            aria-label={t(relatedEntityId ? "词条关联图谱" : "词条关系网")}>
              <Presence {...dense ? {} : { initial: false }}>
                {visibleGraph.nodes.map((node) => {
                const radius = nodeRadius(node.name) * degreeScale(degrees.get(node.id) ?? 0);
                return (
                <div key={node.id} className="graph-node-position" data-graph-position={node.id}
                  data-search-match={searchMatches.has(node.id) || undefined}
                  data-centered={node.id === centeredNodeId} style={{ width: 2 * radius, height: 2 * NODE_HALF_HEIGHT }}>
                <Card className="graph-node graph-node-glass"
                  data-node-id={node.id}
                  data-centered={node.id === centeredNodeId}
                  {...dense ? {} : {
                    initial: motionEnabled ? { scale: .94, opacity: 0 } : false as const,
                    animate: { scale: 1, opacity: 1 },
                    exit: { scale: .94, opacity: 0, transition: { duration: motionEnabled ? .12 : 0 } },
                    whileHover: active.feedback ? { scale: HOVER_SCALE } : undefined,
                    transition: motionEnabled || active.feedback ? {
                      scale: { type: "spring" as const, stiffness: 320, damping: 28 },
                      opacity: { duration: 0.2, ease: [.22, 1, .36, 1] as const },
                    } : { duration: 0 },
                  }}
                  style={{
                    "--node-color": entityColors.get(node.id) ?? node.color,
                    "--graph-scale": 1,
                  } as CSSProperties}>
                  <div className="graph-node-surface" aria-hidden="true" />
                  <button
                    type="button"
                    className="graph-node-hit"
                    aria-label={t("{name}，单击居中，双击查看局部图谱").replace("{name}", () => node.name)}
                    aria-pressed={node.id === centeredNodeId}
                    title={`${node.name} · ${typeNames.get(node.type_id) ?? t("词条")}`}
                    onPointerDown={(event) => {
                      stopCameraAnimation();
                      const worldScale = viewScale * camera.current.zoom;
                      if (event.button !== 0 || !writable || !worldScale) return;
                      const point = scene.getPoint(node.id);
                      drag.current = {
                        id: node.id,
                        x: event.clientX,
                        y: event.clientY,
                        worldX: point ? point.x / WIDTH : node.x,
                        worldY: point ? point.y / HEIGHT : node.y,
                        scale: worldScale,
                        moved: false,
                      };
                      event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onClick={() => handleNodeClick(node)}
                    onMouseEnter={() => scene.setHovered(node.id)}
                    onMouseLeave={() => scene.setHovered("")}
                    onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) scene.setHovered(node.id); }}
                    onBlur={() => scene.setHovered("")}
                    onDoubleClick={() => openNode(node.id)}
                    aria-haspopup="menu"
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      openNodeMenu(event.currentTarget, node);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                        event.preventDefault();
                        openNodeMenu(event.currentTarget, node);
                      } else if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openNode(node.id);
                      }
                    }}
                  >
                    <span className="graph-node-star" aria-hidden="true" />
                    <span className="graph-node-copy">
                      <span className="graph-node-name">{node.name}</span>
                      <span className="graph-node-type">
                        {typeNames.get(node.type_id) ?? t("词条")}
                      </span>
                    </span>
                  </button>
                </Card>
                </div>
              ); })}
              </Presence>
          </div>
          </div>
        ) : (
          <div className="empty-view graph-empty">
            <Network size={22} />
            <strong>{t(relatedEntityId ? "关联图谱暂无节点" : "关系网暂无节点")}</strong>
            {typeFilters.length > 0 && (
              <button type="button" className="secondary-button"
                onClick={() => setTypeSelection({ centerId: relatedEntityId, ids: EMPTY_TYPES })}>
                {t("清除类型筛选")}
              </button>
            )}
          </div>
        )}
        <GraphNodeMenu ref={menu} scene={scene} language={language} motionEnabled={active.menus} writable={writable}
          onGraph={openNode} onSelect={id => { resetFocus(); onSelect(id); }} onDelete={onDelete} />
      </div>
    </div>
  );
}
