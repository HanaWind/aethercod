import type { GraphData, GraphNode } from "./api";

export const NODE_HALF_HEIGHT = 26;
export const HOVER_SCALE = 1.05;
export const GPU_EDGE_THRESHOLD = 256;
export const OVERVIEW_NODE_THRESHOLD = 350;
export const LARGE_NEIGHBORHOOD = 48;
export const isDenseGraph = (nodes: number, edges: number) => nodes >= 100 || edges >= GPU_EDGE_THRESHOLD;
export const nodeRadius = (name: string) => Math.max(70, Math.min(101, name.length * 4 + 42));
export const degreeScale = (degree: number) => 1 + Math.min(0.12, degree * 0.018);

const NODE_GAP = 14;
const cellWidth = 2 * 101 * 1.12 * HOVER_SCALE + NODE_GAP;
const cellHeight = 2 * NODE_HALF_HEIGHT * HOVER_SCALE + NODE_GAP;
type Point = { x: number; y: number };
type PositionedNode = GraphNode & Point;
type Edges = GraphData["edges"];
type Degrees = ReadonlyMap<string, number>;

function neighborsById(edges: Edges) {
  const neighbors = new Map<string, Set<string>>();
  for (const { source_id, target_id } of edges) {
    if (!neighbors.has(source_id)) neighbors.set(source_id, new Set());
    if (!neighbors.has(target_id)) neighbors.set(target_id, new Set());
    neighbors.get(source_id)!.add(target_id);
    neighbors.get(target_id)!.add(source_id);
  }
  return neighbors;
}

function breadthFirst(neighbors: ReadonlyMap<string, ReadonlySet<string>>, center: string) {
  const distances = new Map([[center, 0]]);
  const queue = [center];
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index];
    const distance = distances.get(id)! + 1;
    for (const neighbor of neighbors.get(id) ?? []) {
      if (distances.has(neighbor)) continue;
      distances.set(neighbor, distance);
      queue.push(neighbor);
    }
  }
  return distances;
}

export function graphDistances(edges: Edges, center: string) {
  return breadthFirst(neighborsById(edges), center);
}

export function degreeById(nodes: GraphNode[], edges: Edges) {
  const degree = new Map(nodes.map(({ id }) => [id, 0]));
  for (const edge of edges) {
    degree.set(edge.source_id, (degree.get(edge.source_id) ?? 0) + 1);
    degree.set(edge.target_id, (degree.get(edge.target_id) ?? 0) + 1);
  }
  return degree;
}

const byType = (a: GraphNode, b: GraphNode) =>
  a.type_id.localeCompare(b.type_id) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

function connectedComponents(nodes: GraphNode[], neighbors: ReturnType<typeof neighborsById>) {
  const remaining = new Map(nodes.map((node) => [node.id, node]));
  const components: GraphNode[][] = [];
  for (const node of nodes) {
    if (!remaining.delete(node.id)) continue;
    const component = [node];
    for (const current of component) {
      for (const id of neighbors.get(current.id) ?? []) {
        const neighbor = remaining.get(id);
        if (neighbor) {
          component.push(neighbor);
          remaining.delete(id);
        }
      }
    }
    components.push(component);
  }
  return components.sort((a, b) => b.length - a.length || byType(a[0], b[0]));
}

function occupiedSpace(degrees: Degrees, tolerance = 0) {
  type Cell = Array<Point & { halfWidth: number }>;
  const rows = new Map<number, Map<number, Cell>>();
  const radius = (node: GraphNode) => nodeRadius(node.name) * degreeScale(degrees.get(node.id) ?? 0) * HOVER_SCALE;
  return {
    radius,
    blockingCard(node: PositionedNode, halfWidth = radius(node)) {
      const col = Math.floor(node.x / cellWidth);
      const row = Math.floor(node.y / cellHeight);
      for (let y = row - 1; y <= row + 1; y++) {
        const cells = rows.get(y);
        if (!cells) continue;
        for (let x = col - 1; x <= col + 1; x++) {
          const cell = cells.get(x);
          if (!cell) continue;
          for (const other of cell) {
            if (Math.abs(node.x - other.x) < halfWidth + other.halfWidth + NODE_GAP - tolerance &&
                Math.abs(node.y - other.y) < cellHeight - tolerance) return other;
          }
        }
      }
      return undefined;
    },
    add(node: PositionedNode) {
      const col = Math.floor(node.x / cellWidth);
      const row = Math.floor(node.y / cellHeight);
      let cells = rows.get(row);
      if (!cells) rows.set(row, cells = new Map());
      let cell = cells.get(col);
      if (!cell) cells.set(col, cell = []);
      cell.push({ x: node.x, y: node.y, halfWidth: radius(node) });
    },
  };
}

export function separateGraphNodes(nodes: GraphNode[], width: number, height: number, degrees: Degrees) {
  // Round-tripping through normalized coordinates can shorten an exact gap
  // by a fraction of a pixel. Don't move an entire row on restore or drag.
  const occupied = occupiedSpace(degrees, width === 1 && height === 1 ? 0 : 1e-7);
  return nodes.map((node) => {
    const preferred = { ...node, x: node.x * width, y: node.y * height };
    const point = { ...preferred };
    const halfWidth = occupied.radius(node);
    if (occupied.blockingCard(point, halfWidth)) {
      // Visit the same square rings in the original top/bottom/left/right
      // order. A card blocking one candidate also blocks a run along that
      // side, so skip to its far edge before testing another point.
      const next = [0, 0, 0, 0];
      search: for (let ring = 1; ; ring++) {
        next.fill(-ring);
        for (let offset = -ring; offset <= ring; offset++) {
          for (let side = 0; side < 4; side++) {
            if (offset < next[side]) continue;
            const horizontal = side < 2;
            const fixed = side % 2 ? ring : -ring;
            point.x = preferred.x + (horizontal ? offset : fixed) * 32;
            point.y = preferred.y + (horizontal ? fixed : offset) * 24;
            const hit = occupied.blockingCard(point, halfWidth);
            if (!hit) break search;
            next[side] = Math.floor(horizontal
              ? (hit.x + halfWidth + hit.halfWidth + NODE_GAP - preferred.x) / 32
              : (hit.y + cellHeight - preferred.y) / 24);
          }
        }
      }
    }
    occupied.add(point);
    return { ...node, x: point.x / width, y: point.y / height };
  });
}

export function restoreClusterPositions(clustered: GraphNode[], nodes: GraphNode[],
  width: number, height: number, degrees: Degrees) {
  const saved = nodes.filter(node => node.position_saved);
  if (!saved.length || !clustered.length) return clustered;

  // The virtual canvas grows with the node count and can be much larger
  // than the graph. Allow a margin around the actual automatic placement.
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const { x, y } of clustered) {
    left = Math.min(left, x * width);
    right = Math.max(right, x * width);
    top = Math.min(top, y * height);
    bottom = Math.max(bottom, y * height);
  }
  const nearby = saved.filter(({ x, y }) =>
    x * width >= left - cellWidth && x * width <= right + cellWidth &&
    y * height >= top - 2 * cellHeight && y * height <= bottom + 2 * cellHeight);
  if (!nearby.length) return clustered;

  // Legacy records could come from a different layout. If most are out of
  // bounds, only restore small adjustments near each card's own anchor.
  const restored = new Map(nearby.map(node => [node.id, node]));
  if (nearby.length * 2 < saved.length) {
    for (const { id, x, y } of clustered) {
      const point = restored.get(id);
      if (point && (Math.abs(point.x - x) * width > 2 * cellWidth ||
                    Math.abs(point.y - y) * height > 3 * cellHeight)) restored.delete(id);
    }
  }
  if (!restored.size) return clustered;
  const ordered = [...restored.values(), ...clustered.filter(node => !restored.has(node.id))];
  const placed = new Map(separateGraphNodes(ordered, width, height, degrees).map(node => [node.id, node]));
  return clustered.map(node => placed.get(node.id)!);
}

function bounds(nodes: PositionedNode[], degrees: Degrees) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const node of nodes) {
    const radius = nodeRadius(node.name) * degreeScale(degrees.get(node.id) ?? 0) * HOVER_SCALE;
    left = Math.min(left, node.x - radius);
    right = Math.max(right, node.x + radius);
    top = Math.min(top, node.y - NODE_HALF_HEIGHT * HOVER_SCALE);
    bottom = Math.max(bottom, node.y + NODE_HALF_HEIGHT * HOVER_SCALE);
  }
  return { left, right, top, bottom };
}

function pack(groups: PositionedNode[][], degrees: Degrees, gap: number, aspect = 1.6) {
  const tiles = groups.map((nodes) => {
    const box = bounds(nodes, degrees);
    return { nodes, ...box, width: box.right - box.left, height: box.bottom - box.top };
  });
  const area = tiles.reduce((sum, tile) => sum + (tile.width + gap) * (tile.height + gap), 0);
  const rowWidth = Math.max(Math.sqrt(area * aspect), ...tiles.map(({ width }) => width));
  let x = 0, y = 0, rowHeight = 0;
  return tiles.flatMap((tile) => {
    if (x > 0 && x + tile.width > rowWidth) {
      x = 0;
      y += rowHeight + gap;
      rowHeight = 0;
    }
    const placed = tile.nodes.map((node) => ({ ...node, x: x + node.x - tile.left, y: y + node.y - tile.top }));
    rowHeight = Math.max(rowHeight, tile.height);
    x += tile.width + gap;
    return placed;
  });
}

function radialLayout(center: GraphNode, rings: GraphNode[][], neighbors: ReturnType<typeof neighborsById>,
  degrees: Degrees, firstRingRadius = 0) {
  const origin = { ...center, x: 0, y: 0 };
  const positions = [origin];
  const angles = new Map([[center.id, 0]]);
  const occupied = occupiedSpace(degrees);
  occupied.add(origin);
  let radius = 0;

  for (const ring of rings) {
    const parents = new Map(ring.map((node) => {
      const visited = [...(neighbors.get(node.id) ?? [])].filter((id) => angles.has(id));
      return [node.id, visited.find((id) => id !== center.id) ?? visited[0]];
    }));
    ring.sort((a, b) => (angles.get(parents.get(a.id) ?? center.id) ?? 0) -
      (angles.get(parents.get(b.id) ?? center.id) ?? 0) || byType(a, b));
    const step = 2 * Math.PI / ring.length;
    const alignment = Math.atan2(
      ring.reduce((sum, node, index) => sum + Math.sin((angles.get(parents.get(node.id) ?? center.id) ?? 0) - index * step), 0),
      ring.reduce((sum, node, index) => sum + Math.cos((angles.get(parents.get(node.id) ?? center.id) ?? 0) - index * step), 0),
    );
    const directions = ring.map((node, index) => {
      const angle = alignment + index * step;
      return {
        angle, x: Math.cos(angle), y: Math.sin(angle) * .62,
        halfWidth: nodeRadius(node.name) * degreeScale(degrees.get(node.id) ?? 0) * HOVER_SCALE,
      };
    });
    radius = Math.max(firstRingRadius, radius + 68, ring.length * 20);
    // A hub can have thousands of neighbors on the same ring. Skip radii
    // where adjacent cards necessarily overlap, keeping the same 12px steps.
    let minimum = radius;
    for (let i = 0; i < directions.length && directions.length > 1; i++) {
      const a = directions[i], b = directions[(i + 1) % directions.length];
      minimum = Math.max(minimum, Math.min(
        (a.halfWidth + b.halfWidth + NODE_GAP) / Math.abs(a.x - b.x),
        cellHeight / Math.abs(a.y - b.y),
      ));
    }
    radius += Math.floor((minimum - radius) / 12) * 12;
    for (;; radius += 12) {
      const trial = occupiedSpace(degrees);
      const placed = ring.map((node, index) => {
        const { angle, x, y } = directions[index];
        return { ...node, angle, x: x * radius, y: y * radius };
      });
      if (!placed.every((node) => {
        if (occupied.blockingCard(node) || trial.blockingCard(node)) return false;
        trial.add(node);
        return true;
      })) continue;
      for (const node of placed) {
        angles.set(node.id, node.angle);
        occupied.add(node);
        positions.push(node);
      }
      break;
    }
  }
  return positions;
}

export function layoutLocalSectors(nodes: GraphNode[], edges: Edges, centerId: string, degrees: Degrees) {
  const center = nodes.find(({ id }) => id === centerId);
  if (!center) return [];
  const neighbors = neighborsById(edges);
  const distances = breadthFirst(neighbors, centerId);
  const rings: GraphNode[][] = [];
  for (const node of nodes) {
    const distance = distances.get(node.id);
    if (distance) (rings[distance - 1] ??= []).push(node);
  }
  // A local graph displays relation names even when zoomed out. Leave room
  // between the center card and its first neighbors for these labels.
  const firstRingRadius = 2 * (nodeRadius(center.name) * degreeScale(degrees.get(center.id) ?? 0) * HOVER_SCALE + 60);
  return radialLayout(center, rings.filter(Boolean), neighbors, degrees, firstRingRadius);
}

export function layoutGlobalConcentric(nodes: GraphNode[], edges: Edges, degrees: Degrees) {
  const neighbors = neighborsById(edges);
  const byDegree = (a: GraphNode, b: GraphNode) => (degrees.get(b.id) ?? 0) - (degrees.get(a.id) ?? 0) || byType(a, b);
  const components = connectedComponents(nodes, neighbors).map((component) => {
    const [center, ...rest] = component.sort(byDegree);
    const distances = breadthFirst(neighbors, center.id);
    rest.sort((a, b) => distances.get(a.id)! - distances.get(b.id)! || byDegree(a, b));
    const rings: GraphNode[][] = [];
    let cursor = 0;
    for (let capacity = 8; cursor < rest.length; capacity += 10) {
      rings.push(rest.slice(cursor, cursor + capacity));
      cursor += capacity;
    }
    return radialLayout(center, rings, neighbors, degrees);
  });
  return components.length <= 1 ? components[0] ?? [] : pack(components, degrees, 42);
}

export function layoutTypeClusters(nodes: GraphNode[], edges: Edges, degrees: Degrees) {
  const neighbors = neighborsById(edges);
  const components = connectedComponents(nodes, neighbors).map((component) => {
    const groups = new Map<string, GraphNode[]>();
    for (const node of component.sort(byType)) {
      const group = groups.get(node.type_id) ?? [];
      group.push(node);
      groups.set(node.type_id, group);
    }
    const tiles = [...groups.values()].sort((a, b) => b.length - a.length).map((group) => {
      const columns = Math.max(1, Math.ceil(Math.sqrt(group.length / 2)));
      const stride = Math.max(...group.map((node) => 2 * nodeRadius(node.name) * degreeScale(degrees.get(node.id) ?? 0) * HOVER_SCALE)) + NODE_GAP;
      return group.map((node, index) => ({
        ...node,
        x: (index % columns) * stride + (Math.floor(index / columns) % 2 ? Math.min(20, stride / 5) : 0),
        y: Math.floor(index / columns) * cellHeight,
      }));
    });
    const anchors = pack(tiles, degrees, 32);
    let relaxed = anchors;
    // Keep type groups recognizable while pulling connected nodes toward one another.
    for (let pass = 0; pass < 6; pass++) {
      const byId = new Map(relaxed.map((node) => [node.id, node]));
      relaxed = anchors.map((anchor) => {
        const linked = [...(neighbors.get(anchor.id) ?? [])].map((id) => byId.get(id))
          .filter((node): node is PositionedNode => Boolean(node));
        if (!linked.length) return anchor;
        const dx = linked.reduce((sum, node) => sum + node.x - anchor.x, 0) / linked.length;
        const dy = linked.reduce((sum, node) => sum + node.y - anchor.y, 0) / linked.length;
        return { ...anchor, x: anchor.x + Math.max(-42, Math.min(42, dx * .22)),
          y: anchor.y + Math.max(-30, Math.min(30, dy * .24)) };
      });
    }
    return separateGraphNodes(relaxed, 1, 1, degrees);
  });
  return pack(components, degrees, 44);
}
