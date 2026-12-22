import { HOVER_SCALE, NODE_HALF_HEIGHT } from "./graphLayout";
import type { Curve } from "./graphEdges";

type Point = { x: number; y: number };
export type GraphStroke = Curve & {
  source: Point & { id: string; color: string };
  target: Point & { id: string; color: string };
  label: string;
  labelWidth: number;
  anchor: Point;
};
type Placement = Point & { edge: GraphStroke; dx: number; dy: number };
type Cell = { edges: GraphStroke[]; labels?: Placement[] };
type Box = { left: number; right: number; top: number; bottom: number };
const cellWidth = 256, cellHeight = 144;
const key = (col: number, row: number) => col + ":" + row;

// All spatial tests use world coordinates. An edge stays at the same level
// while the camera moves, even when one end is outside the viewport.
class Occupancy {
  private cells = new Map<string, Box[]>();

  add(box: Box) {
    for (let row = Math.floor(box.top / cellHeight); row <= Math.floor(box.bottom / cellHeight); row++) {
      for (let col = Math.floor(box.left / cellWidth); col <= Math.floor(box.right / cellWidth); col++) {
        const id = key(col, row);
        const cell = this.cells.get(id);
        if (cell) cell.push(box);
        else this.cells.set(id, [box]);
      }
    }
  }

  overlaps(box: Box) {
    for (let row = Math.floor(box.top / cellHeight); row <= Math.floor(box.bottom / cellHeight); row++) {
      for (let col = Math.floor(box.left / cellWidth); col <= Math.floor(box.right / cellWidth); col++) {
        const cell = this.cells.get(key(col, row));
        if (cell?.some(other => box.left < other.right && box.right > other.left &&
          box.top < other.bottom && box.bottom > other.top)) return true;
      }
    }
    return false;
  }
}

export function fade(value: number, from: number, to: number) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export class GraphDetails {
  private cells = new Map<string, Cell>();
  private nodes = new Occupancy();
  private placed = new Occupancy();
  private focusEdges?: ReadonlySet<GraphStroke>;
  private focusLabels: Placement[] = [];
  private factor = 1;

  constructor(nodes: Iterable<Point & { radius: number }>, edges: GraphStroke[],
    adjacent: ReadonlyMap<string, ReadonlySet<GraphStroke>>) {
    for (const node of nodes) {
      const w = node.radius * HOVER_SCALE, h = NODE_HALF_HEIGHT * HOVER_SCALE;
      this.nodes.add({ left: node.x - w, right: node.x + w, top: node.y - h, bottom: node.y + h });
    }
    for (const edge of edges) {
      const { x, y } = edge.anchor;
      const id = key(Math.floor(x / cellWidth), Math.floor(y / cellHeight));
      const cell = this.cells.get(id);
      if (cell) cell.edges.push(edge);
      else this.cells.set(id, { edges: [edge] });
    }
    for (const cell of this.cells.values()) {
      for (const edge of cell.edges) {
        const degree = Math.max(adjacent.get(edge.source.id)!.size, adjacent.get(edge.target.id)!.size);
        const density = Math.max(cell.edges.length, degree / 2);
        edge.density = density <= 2 ? 0 : density <= 5 ? 1 : density <= 10 ? 2 : 3;
      }
    }
  }

  setMaxScale(maxScale: number) {
    // In a large library even 500% can be too small for 11px text. Reserve
    // larger slots at that viewport size, without reflowing on every zoom.
    const factor = Math.max(1, Math.min(4, 1 / maxScale));
    if (this.factor === factor) return;
    this.factor = factor;
    this.focusEdges = undefined;
    this.placed = new Occupancy();
    for (const cell of this.cells.values()) cell.labels = undefined;
  }

  private place(edge: GraphStroke, occupied: Occupancy, factor: number, focused = false) {
    const { source, target, controlX, controlY } = edge;
    const radius = (edge.labelWidth / 2 + 10) * factor;
    const halfHeight = 12 * factor;
    // Try positions on the actual curve. Keep the direction marker and
    // caption together so they cannot migrate onto a nearby parallel line.
    const step = Math.min(.13, 48 * factor / (Math.hypot(target.x - source.x, target.y - source.y) || 1));
    for (const shift of focused ? [0, 1, -1, 2, -2, .5, -.5, 1.5, -1.5, 2.5, -2.5] : [0, 1, -1, 2, -2]) {
      const t = .5 + shift * step, u = 1 - t;
      const ax = u * source.x + t * controlX, ay = u * source.y + t * controlY;
      const bx = u * controlX + t * target.x, by = u * controlY + t * target.y;
      const x = u * ax + t * bx, y = u * ay + t * by;
      const box = { left: x - radius, right: x + radius, top: y - halfHeight, bottom: y + halfHeight };
      if (this.nodes.overlaps(box) || occupied.overlaps(box)) continue;
      const length = Math.hypot(bx - ax, by - ay);
      if (!length) continue;
      occupied.add(box);
      return { x, y, edge, dx: (bx - ax) / length, dy: (by - ay) / length };
    }
  }

  labels(center: Point, scale: number, width: number, height: number, local: boolean,
    highlighted?: ReadonlySet<GraphStroke>) {
    const factor = this.factor;
    const size = scale * factor;
    const labels: Placement[] = [];
    const emphasis = !!highlighted || local;
    const amount = emphasis ? fade(size, .23, .46) : fade(size, .66, 1);
    if (!amount) return;
    if (highlighted) {
      if (highlighted !== this.focusEdges) {
        this.focusEdges = highlighted;
        this.focusLabels = [];
        const occupied = new Occupancy();
        for (const edge of highlighted) {
          const label = this.place(edge, occupied, factor, true);
          if (label) this.focusLabels.push(label);
        }
      }
      return { labels: this.focusLabels, factor, amount, emphasis };
    }
    // Only place labels for tiles near the viewport. Cache occupied slots
    // independently of the spotlight, including tiles with no free space.
    const halfWidth = width / (2 * scale) + 230 * factor;
    const halfHeight = height / (2 * scale) + 120 * factor;
    for (let row = Math.floor((center.y - halfHeight) / cellHeight); row <= Math.floor((center.y + halfHeight) / cellHeight); row++) {
      for (let col = Math.floor((center.x - halfWidth) / cellWidth); col <= Math.floor((center.x + halfWidth) / cellWidth); col++) {
        const cell = this.cells.get(key(col, row));
        if (!cell) continue;
        if (!cell.labels) {
          cell.labels = [];
          for (const edge of cell.edges) {
            const label = this.place(edge, this.placed, factor, local);
            if (label) cell.labels.push(label);
            if (!local && cell.labels.length >= 4) break;
          }
        }
        labels.push(...cell.labels);
      }
    }
    return { labels, factor, amount, emphasis };
  }
}
