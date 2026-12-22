import { HOVER_SCALE, NODE_HALF_HEIGHT, LARGE_NEIGHBORHOOD } from "./graphLayout";

export type OverviewCard = {
  id: string; name: string; type: string; color: string; radius: number;
  x: number; y: number;
};

type OverviewRaster = {
  x: number; y: number; width: number; height: number; scale: number;
  image?: HTMLCanvasElement;
};

type CardState = "normal" | "neighbor";

function shorten(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  const chars = Array.from(text.slice(0, 64));
  let low = 0, high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(chars.slice(0, mid).join("") + "…").width <= width) low = mid;
    else high = mid - 1;
  }
  return chars.slice(0, low).join("") + "…";
}

// At overview zoom thousands of individual glass surfaces are only a few
// pixels high. Cache their shared backgrounds and draw only visible cards.
// Buttons remain in the DOM for pointer capture, focus and the context menu.
export class GraphOverview {
  private canvas = document.createElement("canvas");
  private foreground = document.createElement("canvas");
  private hovered = "";
  private hoverStart = 0;
  private frame = 0;
  private backgrounds = new Map<string, HTMLCanvasElement>();
  private labels = new WeakMap<OverviewCard, [string, string]>();
  private raster?: OverviewRaster;
  private font = "";
  private title = "";
  private subtitle = "";
  private base = "";
  private border = "";

  constructor(host: HTMLElement) {
    this.canvas.className = "graph-overview";
    this.canvas.hidden = this.foreground.hidden = true;
    host.append(this.canvas, this.foreground);
    this.refresh(host);
  }

  refresh(host: HTMLElement) {
    const css = getComputedStyle(host);
    this.font = css.fontFamily;
    this.title = css.getPropertyValue("--lg-foreground").trim();
    this.subtitle = css.getPropertyValue("--lg-secondary").trim();
    this.base = css.getPropertyValue("--graph-node-base").trim();
    this.border = css.getPropertyValue("--lg-hairline").trim();
    this.backgrounds.clear();
    this.resetLabels();
  }

  resetLabels() {
    this.labels = new WeakMap();
    this.raster = undefined;
  }

  private paintCard(ctx: CanvasRenderingContext2D, width: number, color: string, state: CardState, scale: number) {
    ctx.beginPath();
    ctx.roundRect(.5, .5, width - 1, 2 * NODE_HALF_HEIGHT - 1, 12);
    ctx.fillStyle = this.base;
    ctx.shadowBlur = 9 * scale;
    ctx.shadowOffsetY = 3 * scale;
    ctx.shadowColor = "rgb(22 30 50 / 10%)";
    ctx.fill();
    ctx.shadowBlur = ctx.shadowOffsetY = 0;
    const gradient = ctx.createLinearGradient(width * .25, -20, width * .75, 72);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "transparent");
    ctx.globalAlpha = .09;
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = this.border;
    ctx.stroke();
    if (state === "neighbor") {
      ctx.shadowColor = color;
      ctx.shadowBlur = 12 * scale;
    }
    ctx.globalAlpha = state === "neighbor" ? .62 : .31;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(15.5, NODE_HALF_HEIGHT, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private background(ctx: CanvasRenderingContext2D, node: OverviewCard, state: CardState, zoom: number) {
    const x = node.x - node.radius, y = node.y - NODE_HALF_HEIGHT;
    const width = Math.round(node.radius * 2);
    const key = width + node.color + state;
    let tile = this.backgrounds.get(key);
    // Don't allocate a new HTML canvas per frame for libraries with many
    // distinct colors. At high zoom draw directly for full resolution.
    if (zoom > 1 || (!tile && this.backgrounds.size >= 256)) {
      ctx.save();
      ctx.translate(x, y);
      this.paintCard(ctx, 2 * node.radius, node.color, state, zoom);
      ctx.restore();
      return;
    }
    if (!tile) {
      tile = document.createElement("canvas");
      tile.width = width + 20;
      tile.height = 2 * NODE_HALF_HEIGHT + 20;
      const pen = tile.getContext("2d")!;
      pen.translate(10, 10);
      this.paintCard(pen, width, node.color, state, 1);
      this.backgrounds.set(key, tile);
    }
    ctx.drawImage(tile, x - 10, y - 10);
  }

  // For large static layouts, pan and zoom a cached image of the entire
  // overview. Share one 6 MP budget between normal and dimmed views. At
  // higher zoom draw visible cards directly for full text resolution.
  private bounds(nodes: Iterable<OverviewCard>): OverviewRaster {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const { x, y, radius } of nodes) {
      left = Math.min(left, x - radius);
      right = Math.max(right, x + radius);
      top = Math.min(top, y - NODE_HALF_HEIGHT);
      bottom = Math.max(bottom, y + NODE_HALF_HEIGHT);
    }
    const width = right - left + 28, height = bottom - top + 28;
    const scale = Math.min(.5, 4096 / Math.max(width, height), Math.sqrt(6_000_000 / (width * height)));
    return { x: (left + right) / 2, y: (top + bottom) / 2, scale,
      width: Math.ceil(width * scale), height: Math.ceil(height * scale) };
  }

  draw(nodes: ReadonlyMap<string, OverviewCard>, center: { x: number; y: number }, zoom: number, w: number, h: number,
    geometryChanged: boolean, settled: boolean) {
    if (geometryChanged) this.raster = undefined;
    this.canvas.hidden = false;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    const ctx = this.canvas.getContext("2d")!;
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
    if (settled && nodes.size >= 1200 && zoom <= .5) {
      const raster = this.raster ??= this.bounds(nodes.values());
      if (zoom <= raster.scale) {
        if (!raster.image) {
          const tile = document.createElement("canvas");
          tile.width = raster.width;
          tile.height = raster.height;
          this.paint(tile.getContext("2d")!, nodes.values(), raster, raster.scale, "normal");
          raster.image = tile;
        }
        const image = raster.image;
        const width = image.width * zoom / raster.scale, height = image.height * zoom / raster.scale;
        ctx.globalAlpha = 1;
        ctx.drawImage(image, (w - width) / 2 + (raster.x - center.x) * zoom,
          (h - height) / 2 + (raster.y - center.y) * zoom, width, height);
        return;
      }
    }
    this.paint(ctx, nodes.values(), center, zoom, "normal");
  }

  drawHighlights(nodes: ReadonlyMap<string, OverviewCard>, center: { x: number; y: number }, zoom: number,
    lit: ReadonlySet<string> | undefined, hover: string) {
    cancelAnimationFrame(this.frame);
    this.canvas.classList.toggle("is-muted", !!lit);
    this.foreground.hidden = !lit;
    if (hover !== this.hovered) {
      this.hovered = hover;
      this.hoverStart = performance.now();
    }
    if (!lit) return;
    const { width, height } = this.canvas;
    if (this.foreground.width !== width) this.foreground.width = width;
    if (this.foreground.height !== height) this.foreground.height = height;
    const ctx = this.foreground.getContext("2d")!;
    const active = hover && !this.foreground.closest(".motion-disabled") && nodes.get(hover);
    const neighbors: OverviewCard[] = [];
    for (const id of lit) {
      const node = nodes.get(id);
      if (node && node !== active) neighbors.push(node);
    }
    const draw = (now: number) => {
      ctx.resetTransform();
      ctx.clearRect(0, 0, width, height);
      this.paint(ctx, neighbors, center, zoom, "neighbor");
      if (active) {
        const t = lit.size > LARGE_NEIGHBORHOOD ? 1 : Math.min(1, Math.max(0, (now - this.hoverStart) / 160));
        const scale = 1 + (HOVER_SCALE - 1) * (1 - (1 - t) ** 3);
        // Scale the card around its center without moving its hit target.
        const origin = { x: active.x + (center.x - active.x) / scale, y: active.y + (center.y - active.y) / scale };
        this.paint(ctx, [active], origin, zoom * scale, "neighbor");
        if (t < 1) this.frame = requestAnimationFrame(draw);
      }
    };
    draw(performance.now());
  }

  private paint(ctx: CanvasRenderingContext2D, nodes: Iterable<OverviewCard>, center: { x: number; y: number },
    zoom: number, state: CardState) {
    const { width: w, height: h } = ctx.canvas;
    ctx.setTransform(zoom, 0, 0, zoom, w / 2 - center.x * zoom, h / 2 - center.y * zoom);
    ctx.textBaseline = "middle";
    const halfWidth = w / (2 * zoom) + 130;
    const halfHeight = h / (2 * zoom) + NODE_HALF_HEIGHT + 10;
    const nameFont = "620 14px " + this.font, typeFont = "400 11px " + this.font;
    const visible: OverviewCard[] = [];
    for (const node of nodes) {
      if (Math.abs(node.x - center.x) > halfWidth || Math.abs(node.y - center.y) > halfHeight) continue;
      visible.push(node);
      ctx.globalAlpha = 1;
      this.background(ctx, node, state, zoom);
      let labels = this.labels.get(node);
      if (!labels) {
        const room = node.radius * 2 - 40;
        ctx.font = nameFont;
        const name = shorten(ctx, node.name, room);
        ctx.font = typeFont;
        labels = [name, shorten(ctx, node.type, room)];
        this.labels.set(node, labels);
      }
    }
    // Draw text in two passes so a full overview needs only two font changes.
    for (const row of [0, 1] as const) {
      ctx.font = row ? typeFont : nameFont;
      ctx.fillStyle = row ? this.subtitle : this.title;
      const dy = row ? 9.5 : -7.8;
      ctx.globalAlpha = 1;
      for (const node of visible) {
        ctx.fillText(this.labels.get(node)![row], node.x - node.radius + 28, node.y + dy);
      }
    }
  }

  hide() {
    cancelAnimationFrame(this.frame);
    this.canvas.hidden = this.foreground.hidden = true;
    this.raster = undefined;
    this.hovered = "";
  }

  dispose() {
    this.hide();
    this.canvas.remove();
    this.foreground.remove();
  }
}
