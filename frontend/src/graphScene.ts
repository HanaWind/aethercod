import { HOVER_SCALE, NODE_HALF_HEIGHT } from "./graphLayout";

type Point = { x: number; y: number };
type SceneNode = Point & { id: string; radius: number };
type SceneEdge = { id: string; sourceId: string; targetId: string; index: number; count: number; labelWidth: number };
type NodeView = SceneNode & { element: HTMLElement; mask: SVGRectElement };
type EdgeView = SceneEdge & {
  element: SVGGElement;
  path: SVGPathElement;
  gradient: SVGLinearGradientElement;
  label: SVGGElement | null;
  labelAnchor?: Point & { normalX: number; normalY: number };
  offset?: number;
  gradientDirty?: boolean;
};
type Move = { node: NodeView; from: Point; to: Point; bend: Point };

const labelOffsets = [0, 18, -18, 32, -32, 46, -46, 60, -60];
const labelScale = 1.02;
const easedLayout = (t: number) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

// Index occupied rectangles in world coordinates. Panning and zooming within
// one label visibility level do not require another placement pass.
type Box = { left: number; right: number; top: number; bottom: number };
const rowHeight = 32;

class LabelSpace {
  private rows = new Map<number, Box[]>();

  constructor(nodes: Iterable<SceneNode>) {
    for (const node of nodes) {
      const width = node.radius * HOVER_SCALE;
      const height = NODE_HALF_HEIGHT * HOVER_SCALE;
      this.reserve({ left: node.x - width, right: node.x + width, top: node.y - height, bottom: node.y + height });
    }
  }

  private reserve(box: Box) {
    for (let i = Math.floor(box.top / rowHeight); i <= Math.floor(box.bottom / rowHeight); i++) {
      const row = this.rows.get(i);
      if (row) row.push(box);
      else this.rows.set(i, [box]);
    }
  }

  tryLabel(x: number, y: number, width: number) {
    const radius = width / 2 + 3;
    const left = x - radius, right = x + radius, top = y - 12, bottom = y + 12;
    for (let i = Math.floor(top / rowHeight); i <= Math.floor(bottom / rowHeight); i++) {
      const row = this.rows.get(i);
      if (!row) continue;
      for (const box of row) {
        if (left < box.right && right > box.left && top < box.bottom && bottom > box.top) return false;
      }
    }
    this.reserve({ left, right, top, bottom });
    return true;
  }
}

export class GraphScene {
  private world: HTMLDivElement | null = null;
  private nodeLayer: HTMLElement | null = null;
  private svg: SVGSVGElement | null = null;
  private mask: SVGMaskElement | null = null;
  private nodes = new Map<string, NodeView>();
  private edges: EdgeView[] = [];
  private adjacent = new Map<string, Set<EdgeView>>();
  private dirtyEdges = new Set<EdgeView>();
  private moves: Move[] = [];
  private start = 0;
  private duration = 0;
  private curved = false;
  private frame = 0;
  private cameraTick: ((now: number) => void) | null = null;
  private cameraDirty = false;
  private viewportSizeDirty = false;
  private spotlightDirty = false;
  private labelsDirty = false;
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
    this.world = world;
    this.nodeLayer = world.querySelector(".graph-node-layer");
    this.svg = world.querySelector(".graph-canvas");
    this.mask = world.querySelector("mask");
    this.basis = basis;
    this.showLocalLabels = showLocalLabels;
    const masks = new Map(Array.from(world.querySelectorAll<SVGRectElement>("[data-mask-node]"), (element) => [element.dataset.maskNode, element]));
    const elements = new Map(Array.from(world.querySelectorAll<HTMLElement>("[data-graph-position]"), (element) => [element.dataset.graphPosition, element]));
    const oldNodes = this.nodes;
    this.nodes = new Map();
    for (const target of nodes) {
      const element = elements.get(target.id);
      const mask = masks.get(target.id);
      if (!element || !mask) continue;
      const previous = oldNodes.get(target.id);
      const node = { ...target, element, mask };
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
        element.style.willChange = "transform";
      }
      this.nodes.set(node.id, node);
    }
    const groups = new Map(Array.from(world.querySelectorAll<SVGGElement>("[data-graph-edge]"), (element) => [element.dataset.graphEdge, element]));
    const labels = new Map(Array.from(world.querySelectorAll<SVGGElement>("[data-edge-label]"), label => [label.dataset.edgeLabel, label]));
    this.edges = edges.flatMap((edge) => {
      const element = groups.get(edge.id);
      const path = element?.querySelector("path");
      const gradient = element?.querySelector("linearGradient");
      return element && path && gradient ? [{ ...edge, element, path, gradient, label: labels.get(edge.id) ?? null }] : [];
    });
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
    this.viewportSizeDirty = true;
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
    this.labelsDirty = true;
    this.schedule();
  }

  moveNode(point: Point) {
    const node = this.nodes.get(this.dragged);
    if (!node) return;
    this.place(node, point.x, point.y);
    this.schedule();
  }

  private place(node: NodeView, x: number, y: number) {
    node.x = x;
    node.y = y;
    const left = x - node.radius;
    const top = y - NODE_HALF_HEIGHT;
    // The camera transforms the whole node layer. Only layout/drag changes
    // touch individual cards, in the same world coordinates as the SVG mask.
    node.element.style.transform = `translate(${left}px, ${top}px)`;
    node.mask.setAttribute("x", String(left));
    node.mask.setAttribute("y", String(top));
    for (const edge of this.adjacent.get(node.id) ?? []) this.dirtyEdges.add(edge);
  }

  setCameraAnimation(tick: ((now: number) => void) | null) {
    if (Boolean(tick) !== Boolean(this.cameraTick)) {
      this.nodeLayer?.classList.toggle("is-zooming", Boolean(tick));
    }
    this.cameraTick = tick;
    if (tick) this.schedule();
  }

  setCamera(center: Point, scale: number, width: number, height: number) {
    // Opening a menu or typing in the filter doesn't move the camera.
    if (!scale || (this.scale === scale && this.width === width && this.height === height &&
        this.center.x === center.x && this.center.y === center.y)) return;
    if ((this.scale >= labelScale) !== (scale >= labelScale)) {
      this.labelsDirty = true;
    }
    this.viewportSizeDirty ||= this.scale !== scale || this.width !== width || this.height !== height;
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
    if (this.hovered === id) return;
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
    const next = this.menuTarget || this.hovered || (this.nodes.has(this.centered) ? this.centered : "");
    if (!force && this.spotlight === next) return;
    this.spotlight = next;
    const highlighted = this.adjacent.get(this.spotlight);
    const neighbors = new Set([this.spotlight]);
    for (const edge of highlighted ?? []) {
      neighbors.add(edge.sourceId);
      neighbors.add(edge.targetId);
    }
    for (const node of this.nodes.values()) {
      node.element.classList.toggle("is-spotlight", node.id === this.spotlight);
      node.element.classList.toggle("is-neighbor", node.id !== this.spotlight && neighbors.has(node.id));
      node.element.classList.toggle("is-dimmed", Boolean(this.spotlight) && !neighbors.has(node.id));
    }
    for (const edge of this.edges) {
      edge.element.classList.toggle("is-highlighted", Boolean(highlighted?.has(edge)));
      edge.element.classList.toggle("is-dimmed", Boolean(this.spotlight) && !highlighted?.has(edge));
    }
    this.labelsDirty = true;
  }

  private updateGeometry(edge: EdgeView) {
    const source = this.nodes.get(edge.sourceId);
    const target = this.nodes.get(edge.targetId);
    if (!source || !target) return;
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const length = Math.hypot(dx, dy) || 1;
    const normalX = -dy / length;
    const normalY = dx / length;
    const direction = source.id < target.id ? 1 : -1;
    const offset = Math.min(.014 * this.basis, length * .13) *
      (edge.count === 1 ? direction : (edge.index - (edge.count - 1) / 2) * direction * 1.6);
    const controlX = (source.x + target.x) / 2 + normalX * offset;
    const controlY = (source.y + target.y) / 2 + normalY * offset;
    edge.path.setAttribute("d", `M ${source.x} ${source.y} Q ${controlX} ${controlY} ${target.x} ${target.y}`);
    edge.gradientDirty = true;
    if (edge.label) edge.labelAnchor = {
      x: (source.x + 2 * controlX + target.x) / 4, y: (source.y + 2 * controlY + target.y) / 4,
      normalX, normalY,
    };
  }

  private drawEdge(edge: EdgeView, space?: LabelSpace) {
    const moved = this.dirtyEdges.has(edge);
    if (moved) this.updateGeometry(edge);
    const highlighted = edge.sourceId === this.spotlight || edge.targetId === this.spotlight;
    if (highlighted && edge.gradientDirty) {
      const source = this.nodes.get(edge.sourceId)!;
      const target = this.nodes.get(edge.targetId)!;
      edge.gradient.setAttribute("x1", String(source.x));
      edge.gradient.setAttribute("y1", String(source.y));
      edge.gradient.setAttribute("x2", String(target.x));
      edge.gradient.setAttribute("y2", String(target.y));
      edge.gradientDirty = false;
    }
    if (!edge.label || !edge.labelAnchor) return;
    const showLabel = highlighted || (!this.spotlight && (this.showLocalLabels || this.scale >= labelScale));
    if (!showLabel) {
      edge.label.classList.toggle("is-hidden", true);
      edge.offset = undefined;
      return;
    }
    const { x, y, normalX, normalY } = edge.labelAnchor;
    const previous = edge.offset;
    if (space) {
      edge.offset = labelOffsets.find(shift =>
        space.tryLabel(x + normalX * shift, y + normalY * shift, edge.labelWidth));
    }
    edge.label.classList.toggle("is-hidden", edge.offset === undefined);
    if (!moved && previous === edge.offset) return;
    const shift = edge.offset ?? 0;
    edge.label.setAttribute("transform", `translate(${x + normalX * shift} ${y + normalY * shift})`);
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
    if (this.cameraDirty) {
      const width = this.width / this.scale;
      const height = this.height / this.scale;
      const x = this.center.x - width / 2;
      const y = this.center.y - height / 2;
      // Keep the SVG and its mask rasterized at viewport size even at maximum zoom.
      if (width > 0 && height > 0) this.svg?.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
      const margin = 24 / this.scale;
      if (this.mask && width > 0 && height > 0) {
        this.setMaskBound("x", x - margin);
        this.setMaskBound("y", y - margin);
        if (this.viewportSizeDirty) {
          this.setMaskBound("width", width + 2 * margin);
          this.setMaskBound("height", height + 2 * margin);
        }
      }
      if (this.nodeLayer) {
        this.nodeLayer.style.transform = `translate(${-x * this.scale}px, ${-y * this.scale}px) scale(${this.scale})`;
      }
      this.cameraDirty = false;
      this.viewportSizeDirty = false;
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
    if (this.labelsDirty || (moving && !this.moves.length && !this.dragged)) {
      const showLabels = this.showLocalLabels || this.spotlight || this.scale >= labelScale;
      const space = showLabels ? new LabelSpace(this.nodes.values()) : undefined;
      for (const edge of this.edges) this.drawEdge(edge, space);
    } else {
      for (const edge of this.dirtyEdges) this.drawEdge(edge);
    }
    this.dirtyEdges.clear();
    this.labelsDirty = false;
  };

  private setMaskBound(name: string, value: number) {
    const text = String(value);
    this.mask?.setAttribute(name, text);
    this.mask?.firstElementChild?.setAttribute(name, text);
  }

  cancelMotion() {
    for (const { node } of this.moves) node.element.style.removeProperty("will-change");
    this.moves = [];
  }

  dispose() {
    this.cancelMotion();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.world = null;
    this.svg = null;
    this.nodeLayer?.classList.remove("is-zooming");
    this.nodeLayer = null;
    this.cameraTick = null;
  }
}
