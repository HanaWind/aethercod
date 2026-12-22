import { createEdgeRenderer, edgeWeights, type Curve } from "./graphEdges";
import { GraphOverview, type OverviewCard } from "./graphOverview";
import { fade, type GraphDetails, type GraphStroke } from "./graphDetails";
import { GPU_EDGE_THRESHOLD } from "./graphLayout";

type Point = { x: number; y: number };
type Frame = {
  cards: ReadonlyMap<string, OverviewCard> | null;
  settled: boolean;
  overviewLit?: ReadonlySet<string>;
  hover: string;
  edges: GraphStroke[];
  highlighted?: ReadonlySet<GraphStroke>;
  spotlight: boolean;
  details?: GraphDetails;
  showLocalLabels: boolean;
  center: Point;
  scale: number;
  width: number;
  height: number;
  geometryChanged: boolean;
  cameraChanged: boolean;
};

function trace(ctx: CanvasRenderingContext2D, edge: Curve) {
  ctx.moveTo(edge.source.x, edge.source.y);
  ctx.quadraticCurveTo(edge.controlX, edge.controlY, edge.target.x, edge.target.y);
}

function resize(canvas: HTMLCanvasElement, width: number, height: number) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

function clear(ctx: CanvasRenderingContext2D, center: Point, scale: number) {
  const { width, height } = ctx.canvas;
  ctx.resetTransform();
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(scale, 0, 0, scale, width / 2 - center.x * scale, height / 2 - center.y * scale);
}

function palette(element: HTMLElement) {
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    line: read("--lg-secondary"), glow: read("--graph-edge-glow"),
    fill: read("--graph-label-fill"), border: read("--line-strong"),
    text: read("--text"), font: "500 11px " + style.fontFamily,
  };
}

// Keep the static captions separate from hover strokes. During rapid pointer
// movement only the small neighborhood is repainted, never the full graph.
export class GraphCanvas {
  private base = document.createElement("canvas");
  private captions = document.createElement("canvas");
  private overlay = document.createElement("canvas");
  private gpu: ReturnType<typeof createEdgeRenderer> = null;
  private colors: ReturnType<typeof palette>;
  private observer: MutationObserver;
  private invalidate: () => void;
  private canAccelerate = true;
  private overview: GraphOverview;
  private batches = edgeWeights.map(() => [] as GraphStroke[]);

  constructor(host: HTMLElement, invalidate: () => void) {
    this.invalidate = invalidate;
    this.colors = palette(host);
    this.base.dataset.renderer = "2d";
    this.captions.className = "graph-captions";
    this.captions.hidden = true;
    host.replaceChildren(this.base, this.captions, this.overlay);
    this.overview = new GraphOverview(host);
    this.observer = new MutationObserver(() => {
      this.colors = palette(host);
      this.overview.refresh(host);
      invalidate();
    });
    const shell = host.closest(".app-shell");
    if (shell) this.observer.observe(shell, { attributes: true, attributeFilter: ["data-theme"] });
    document.fonts.addEventListener("loadingdone", this.fontsLoaded);
    window.addEventListener("resize", invalidate);
  }

  private fontsLoaded = () => {
    this.overview.resetLabels();
    this.invalidate();
  };

  private fallback = () => {
    this.base.removeEventListener("webglcontextlost", this.fallback);
    this.gpu = null;
    const canvas = document.createElement("canvas");
    canvas.dataset.renderer = "2d";
    this.base.replaceWith(canvas);
    this.base = canvas;
    this.invalidate();
  };

  draw({ cards, settled, overviewLit, hover, edges, highlighted, spotlight, details, showLocalLabels, center, scale, width, height,
    geometryChanged, cameraChanged }: Frame) {
    if (!width || !height) return;
    if (this.canAccelerate && edges.length >= GPU_EDGE_THRESHOLD) {
      this.canAccelerate = false;
      const canvas = document.createElement("canvas");
      this.gpu = createEdgeRenderer(canvas);
      if (this.gpu) {
        canvas.dataset.renderer = "webgl2";
        canvas.addEventListener("webglcontextlost", this.fallback);
        this.batches = edgeWeights.map(() => [] as GraphStroke[]);
        this.base.replaceWith(canvas);
        this.base = canvas;
        geometryChanged = true;
      }
    }
    const ratio = Math.min(window.devicePixelRatio || 1, 2, 8192 / Math.max(width, height));
    const zoom = scale * ratio;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    const left = center.x - width / (2 * scale), right = center.x + width / (2 * scale);
    const top = center.y - height / (2 * scale), bottom = center.y + height / (2 * scale);
    const colors = this.colors;

    if (geometryChanged || cameraChanged || this.base.width !== w || this.base.height !== h) {
      resize(this.base, w, h);
      const opacity = .23 + .14 * fade(scale, .15, 1.2);
      if (this.gpu) {
        if (geometryChanged) this.gpu.upload(edges);
        this.gpu.draw(center, zoom, colors.line, opacity);
      } else {
        const ctx = this.base.getContext("2d");
        if (ctx) {
          clear(ctx, center, zoom);
          ctx.strokeStyle = colors.line;
          if (geometryChanged || !this.batches.some(group => group.length)) {
            for (const group of this.batches) group.length = 0;
            for (const edge of edges) this.batches[edge.density].push(edge);
          }
          ctx.lineWidth = Math.max(1.35, .64 / zoom);
          for (const [level, group] of this.batches.entries()) {
            if (!group.length) continue;
            ctx.globalAlpha = opacity * edgeWeights[level];
            ctx.beginPath();
            for (const edge of group) {
              const { source, target, controlX, controlY } = edge;
              if (Math.min(source.x, target.x, controlX) > right || Math.max(source.x, target.x, controlX) < left ||
                  Math.min(source.y, target.y, controlY) > bottom || Math.max(source.y, target.y, controlY) < top) continue;
              trace(ctx, edge);
            }
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
      const labels = details?.labels(center, scale, width, height, showLocalLabels);
      this.captions.hidden = !labels?.labels.length;
      if (labels?.labels.length) {
        resize(this.captions, w, h);
        const ctx = this.captions.getContext("2d");
        if (ctx) {
          clear(ctx, center, zoom);
          this.drawLabels(ctx, labels, scale, left, right, top, bottom);
        }
      }
    }
    this.base.classList.toggle("is-dimmed", spotlight);
    this.captions.classList.toggle("is-muted", spotlight);
    if (cards) {
      if (geometryChanged || cameraChanged) {
        this.overview.draw(cards, center, zoom, w, h, geometryChanged, settled);
      }
      this.overview.drawHighlights(cards, center, zoom, overviewLit, hover);
    } else {
      this.overview.hide();
    }
    this.overlay.hidden = !spotlight;
    if (this.overlay.hidden) return;
    resize(this.overlay, w, h);
    const ctx = this.overlay.getContext("2d");
    if (!ctx) return;
    clear(ctx, center, zoom);
    if (highlighted?.size) {
      ctx.lineWidth = Math.max(2, 1.5 / scale);
      ctx.shadowColor = colors.glow;
      ctx.shadowBlur = highlighted.size <= 40 ? Math.min(8, 3 * zoom) : 0;
      for (const edge of highlighted) {
        const { source, target, controlX, controlY } = edge;
        if (Math.min(source.x, target.x, controlX) > right || Math.max(source.x, target.x, controlX) < left ||
            Math.min(source.y, target.y, controlY) > bottom || Math.max(source.y, target.y, controlY) < top) continue;
        const stroke = ctx.createLinearGradient(source.x, source.y, target.x, target.y);
        stroke.addColorStop(0, source.color);
        stroke.addColorStop(1, target.color);
        ctx.strokeStyle = stroke;
        ctx.beginPath();
        trace(ctx, edge);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      const labels = details?.labels(center, scale, width, height, showLocalLabels, highlighted);
      if (labels) this.drawLabels(ctx, labels, scale, left, right, top, bottom);
    }
  }

  private drawLabels(ctx: CanvasRenderingContext2D, labels: NonNullable<ReturnType<GraphDetails["labels"]>>,
    scale: number, left: number, right: number, top: number, bottom: number) {
    const colors = this.colors;
    ctx.font = colors.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = ctx.lineCap = "round";
    const size = Math.min(labels.factor, Math.max(1, 1 / scale));
    for (const { x, y, dx, dy, edge } of labels.labels) {
      const { label, labelWidth, density } = edge;
      const radius = (labelWidth + 14) / 2;
      if (x + radius * size < left || x - radius * size > right || y + 9 * size < top || y - 9 * size > bottom) continue;
      const alpha = labels.emphasis ? labels.amount : fade(labels.amount, density * .18, .52 + density * .16);
      if (!alpha) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.scale(size, size);
      ctx.fillStyle = colors.fill;
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.roundRect(-radius, -9, 2 * radius, 18, 9);
      ctx.fill();
      ctx.stroke();
      const side = dx < 0 ? -1 : 1;
      ctx.fillStyle = colors.text;
      ctx.fillText(label, -side * 6, 0, labelWidth - 10);
      // Follow the tangent at the chosen label position, including reverse edges.
      ctx.translate(side * (radius - 10), 0);
      ctx.transform(dx, dy, -dy, dx, 0, 0);
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(4, 0);
      ctx.moveTo(1, -3);
      ctx.lineTo(4, 0);
      ctx.lineTo(1, 3);
      ctx.stroke();
      ctx.restore();
    }
  }

  dispose() {
    this.observer.disconnect();
    document.fonts.removeEventListener("loadingdone", this.fontsLoaded);
    window.removeEventListener("resize", this.invalidate);
    this.base.removeEventListener("webglcontextlost", this.fallback);
    this.gpu?.dispose();
    this.base.remove();
    this.captions.remove();
    this.overlay.remove();
    this.overview.dispose();
  }
}
