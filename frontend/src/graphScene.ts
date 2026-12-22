import { isDenseGraph, LARGE_NEIGHBORHOOD, NODE_HALF_HEIGHT, OVERVIEW_NODE_THRESHOLD } from "./graphLayout";
import { GraphCanvas } from "./graphCanvas";
import { GraphDetails, type GraphStroke } from "./graphDetails";

type Point = { x: number; y: number };
type SceneNode = Point & { id: string; radius: number; color: string; name: string; type: string };
type SceneEdge = { sourceId: string; targetId: string; index: number; count: number; label: string; labelWidth: number };
type NodeView = SceneNode & { element: HTMLElement };
type EdgeView = SceneEdge & GraphStroke;
type Move = { node: NodeView; from: Point; to: Point; bend: Point };

const easedLayout = (t: number) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

export class GraphScene {
  private world: HTMLDivElement | null = null;
  private nodeLayer: HTMLElement | null = null;
  private surface: GraphCanvas | null = null;
  private litNodes = new Set<string>();
  private overviewLit?: ReadonlySet<string>;
  private hoverLeaveTimer?: number;
  private nodes = new Map<string, NodeView>();
  private edges: EdgeView[] = [];
  private adjacent = new Map<string, Set<EdgeView>>();
  private dirtyEdges = new Set<EdgeView>();
  private geometryChanged = false;
  private moves: Move[] = [];
  private start = 0;
  private duration = 0;
  private curved = false;
  private frame = 0;
  private cameraTick: ((now: number) => void) | null = null;
  private cameraDirty = false;
  private spotlightDirty = false;
  private focusDirty = false;
  private details?: GraphDetails;
  private maxScale = 1;
  private scale = 1;
  private width = 0;
  private height = 0;
  private center: Point = { x: 0, y: 0 };
  private showLocalLabels = false;
  private centered = "";
  private hovered = "";
  private spotlight = "";
  private menuTarget = "";
  private dragged = "";

  attach(world: HTMLDivElement, nodes: SceneNode[], edges: SceneEdge[], basis: number, showLocalLabels: boolean, duration: number, curved: boolean) {
    this.cancelMotion();
    if (this.world !== world) {
      this.surface?.dispose();
      this.surface = new GraphCanvas(world.querySelector(".graph-canvas")!, () => {
        this.cameraDirty = true;
        this.schedule();
      });
      this.world = world;
    }
    this.nodeLayer = world.querySelector(".graph-node-layer");
    this.basis = basis;
    this.showLocalLabels = showLocalLabels;
    const elements = new Map(Array.from(world.querySelectorAll<HTMLElement>("[data-graph-position]"), (element) => [element.dataset.graphPosition, element]));
    const oldNodes = this.nodes;
    this.nodes = new Map();
    for (const target of nodes) {
      const element = elements.get(target.id);
      if (!element) continue;
      const previous = oldNodes.get(target.id);
      const node = { ...target, element };
      if (previous && this.dragged === node.id) {
        node.x = previous.x;
        node.y = previous.y;
      } else if (duration && previous && (previous.x !== node.x || previous.y !== node.y)) {
        const direction = Number.parseInt(node.id.slice(-2), 16) % 2 ? 1 : -1;
        this.moves.push({ node, from: previous, to: target, bend: {
          x: -(target.y - previous.y) * .28 * direction,
          y: (target.x - previous.x) * .28 * direction,
        } });
        node.x = previous.x;
        node.y = previous.y;
        if (!isDenseGraph(nodes.length, edges.length)) element.style.willChange = "transform";
      }
      this.nodes.set(node.id, node);
    }
    this.edges = [];
    this.geometryChanged = true;
    for (const edge of edges) {
      const source = this.nodes.get(edge.sourceId), target = this.nodes.get(edge.targetId);
      if (!source || !target) continue;
      this.edges.push({ ...edge, source, target, controlX: 0, controlY: 0,
        density: 0, anchor: { x: 0, y: 0 } });
    }
    this.adjacent.clear();
    this.dirtyEdges.clear();
    for (const edge of this.edges) {
      for (const id of [edge.sourceId, edge.targetId]) {
        if (!this.adjacent.has(id)) this.adjacent.set(id, new Set());
        this.adjacent.get(id)?.add(edge);
      }
    }
    for (const node of this.nodes.values()) this.place(node, node.x, node.y);
    if (!this.nodes.has(this.hovered)) this.hovered = "";
    this.applySpotlight(true);
    this.start = performance.now();
    this.duration = duration;
    this.curved = curved;
    this.cameraDirty = true;
    this.flush();
  }

  getPoint(id: string) { return this.nodes.get(id); }

  startDrag(id: string) {
    this.dragged = id;
    this.nodes.get(id)?.element.style.removeProperty("will-change");
    this.moves = this.moves.filter(({ node }) => node.id !== id);
  }

  finishDrag() {
    if (!this.dragged) return;
    this.dragged = "";
    this.geometryChanged = true;
    this.schedule();
  }

  moveNode(point: Point) {
    const node = this.nodes.get(this.dragged);
    if (!node) return;
    this.place(node, point.x, point.y);
    this.schedule();
  }

  private place(node: NodeView, x: number, y: number) {
    // The overview also contains isolated cards with no incident edges.
    this.geometryChanged = true;
    node.x = x;
    node.y = y;
    const left = x - node.radius;
    const top = y - NODE_HALF_HEIGHT;
    // Only layout and drag change individual cards. The camera moves their parent.
    if (this.nodes.size >= OVERVIEW_NODE_THRESHOLD) {
      node.element.style.transform = "";
      node.element.style.left = left + "px";
      node.element.style.top = top + "px";
    } else {
      node.element.style.left = node.element.style.top = "";
      node.element.style.transform = `translate(${left}px, ${top}px)`;
    }
    for (const edge of this.adjacent.get(node.id) ?? []) this.dirtyEdges.add(edge);
  }

  setCameraAnimation(tick: ((now: number) => void) | null) {
    if (Boolean(tick) !== Boolean(this.cameraTick)) {
      this.nodeLayer?.classList.toggle("is-zooming", Boolean(tick));
    }
    this.cameraTick = tick;
    if (tick) this.schedule();
  }

  setCamera(center: Point, scale: number, width: number, height: number, maxScale: number) {
    // Opening a menu or typing in the filter doesn't move the camera.
    if (!scale || (this.scale === scale && this.maxScale === maxScale && this.width === width && this.height === height &&
        this.center.x === center.x && this.center.y === center.y)) return;
    this.maxScale = maxScale;
    this.center = center;
    this.scale = scale;
    this.width = width;
    this.height = height;
    this.cameraDirty = true;
    this.schedule();
  }

  setCentered(id: string) {
    if (this.centered === id) return;
    this.centered = id;
    this.spotlightDirty = true;
    this.schedule();
  }

  setHovered(id: string) {
    window.clearTimeout(this.hoverLeaveTimer);
    if (this.hovered === id) return;
    // Bridge the small gaps between cards without flashing the whole graph
    // back to full brightness while the pointer is traveling to a neighbor.
    if (!id) {
      this.hoverLeaveTimer = window.setTimeout(() => {
        this.hovered = "";
        this.spotlightDirty = true;
        this.schedule();
      }, isDenseGraph(this.nodes.size, this.edges.length) ? 60 : 40);
      return;
    }
    this.hovered = id;
    this.spotlightDirty = true;
    this.schedule();
  }

  setMenuTarget(id: string) {
    this.menuTarget = id;
    this.spotlightDirty = true;
    this.schedule();
  }

  private applySpotlight(force = false) {
    this.spotlightDirty = false;
    const next = [this.menuTarget, this.hovered, this.centered].find(id => this.nodes.has(id)) ?? "";
    this.focusDirty = true;
    if (!force && this.spotlight === next) return;
    this.spotlight = next;
    const neighbors = new Set<string>();
    if (next) neighbors.add(next);
    for (const edge of this.adjacent.get(next) ?? []) {
      neighbors.add(edge.sourceId);
      neighbors.add(edge.targetId);
    }
    // In overview mode the canvas already dims passive cards. Avoid restyling
    // every hit target when the pointer enters or leaves the graph.
    this.nodeLayer?.classList.toggle("has-spotlight", Boolean(next) && this.nodes.size < OVERVIEW_NODE_THRESHOLD);
    // Do not reveal hidden text on thousands of buttons during hover. The
    // foreground canvas paints this neighborhood independently of the cards.
    this.overviewLit = this.nodes.size >= OVERVIEW_NODE_THRESHOLD && next ? neighbors : undefined;
    const domNodes = this.overviewLit && neighbors.size > LARGE_NEIGHBORHOOD ? new Set([next]) : neighbors;
    for (const id of new Set([...this.litNodes, ...domNodes])) {
      const node = this.nodes.get(id);
      if (!node) continue;
      node.element.classList.toggle("is-spotlight", id === next);
      node.element.classList.toggle("is-neighbor", id !== next && domNodes.has(id));
    }
    this.litNodes = domNodes;
  }

  private updateGeometry(edge: EdgeView) {
    const { source, target } = edge;
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const length = Math.hypot(dx, dy) || 1;
    const normalX = -dy / length;
    const normalY = dx / length;
    const direction = edge.sourceId < edge.targetId ? 1 : -1;
    const offset = Math.min(.014 * this.basis, length * .13) *
      (edge.count === 1 ? direction : (edge.index - (edge.count - 1) / 2) * direction * 1.6);
    edge.controlX = (source.x + target.x) / 2 + normalX * offset;
    edge.controlY = (source.y + target.y) / 2 + normalY * offset;
    edge.anchor.x = (source.x + 2 * edge.controlX + target.x) / 4;
    edge.anchor.y = (source.y + 2 * edge.controlY + target.y) / 4;
  }

  private basis = 1400;

  private schedule() {
    if (!this.frame) this.frame = requestAnimationFrame(this.flush);
  }

  private flush = (now = performance.now()) => {
    cancelAnimationFrame(this.frame);
    // Advance the camera before drawing, avoiding a second frame of latency.
    this.cameraTick?.(now);
    this.frame = 0;
    if (!this.world) return;
    if (this.cameraTick) this.schedule();
    if (this.spotlightDirty) this.applySpotlight();
    if (this.cameraDirty && this.nodeLayer) {
      const x = this.width / 2 - this.center.x * this.scale;
      const y = this.height / 2 - this.center.y * this.scale;
      this.nodeLayer.style.transform = `translate(${x}px, ${y}px) scale(${this.scale})`;
    }
    const moving = this.moves.length > 0;
    if (moving) {
      const progress = Math.max(0, Math.min(1, (now - this.start) / this.duration));
      const t = this.curved ? easedLayout(progress) : 1 - (1 - progress) ** 3;
      for (const { node, from, to, bend } of this.moves) {
        const arc = this.curved ? t * (1 - t) : 0;
        this.place(node, from.x + (to.x - from.x) * t + bend.x * arc, from.y + (to.y - from.y) * t + bend.y * arc);
      }
      if (progress === 1) this.cancelMotion();
      else this.schedule();
    }
    const geometryChanged = this.geometryChanged;
    const settled = !this.moves.length && !this.dragged;
    if (geometryChanged) {
      for (const edge of this.dirtyEdges) this.updateGeometry(edge);
      this.details = settled ? new GraphDetails(this.nodes.values(), this.edges, this.adjacent) : undefined;
    }
    if (geometryChanged || this.cameraDirty || this.focusDirty) {
      this.details?.setMaxScale(this.maxScale);
      const highlighted = this.adjacent.get(this.spotlight);
      const overview = this.nodes.size >= OVERVIEW_NODE_THRESHOLD;
      this.nodeLayer?.classList.toggle("is-overview", overview);
      this.surface?.draw({
        cards: overview ? this.nodes : null, settled,
        overviewLit: this.overviewLit, hover: this.hovered === this.spotlight ? this.hovered : "",
        edges: this.edges, highlighted,
        spotlight: Boolean(this.spotlight), details: this.details, showLocalLabels: this.showLocalLabels,
        center: this.center, scale: this.scale,
        width: this.width, height: this.height, geometryChanged, cameraChanged: this.cameraDirty,
      });
    }
    this.cameraDirty = false;
    this.geometryChanged = false;
    this.dirtyEdges.clear();
    this.focusDirty = false;
  };

  cancelMotion() {
    for (const { node } of this.moves) node.element.style.removeProperty("will-change");
    this.moves = [];
  }

  dispose() {
    this.cancelMotion();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.world = null;
    window.clearTimeout(this.hoverLeaveTimer);
    this.surface?.dispose();
    this.surface = null;
    this.details = undefined;
    this.nodes.clear();
    this.edges = [];
    this.adjacent.clear();
    this.litNodes.clear();
    this.overviewLit = undefined;
    this.dirtyEdges.clear();
    this.hovered = "";
    this.dragged = "";
    this.nodeLayer?.classList.remove("is-zooming");
    this.nodeLayer = null;
    this.cameraTick = null;
  }
}
