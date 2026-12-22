// node --test frontend/tests/graph-layout.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { restoreClusterPositions, separateGraphNodes } from "../src/graphLayout.ts";

const width = 6500;
const degrees = new Map();
const card = (id, dx, dy, position_saved = false) =>
  ({ id, name: id, x: .5 + dx / width, y: .5 + dy / width, position_saved });
const auto = [card("a", -300, -100), card("b", 300, -100), card("c", -300, 100), card("d", 300, 100)];
const restore = saved => restoreClusterPositions(auto, saved, width, width, degrees);

test("unrelated positions and invalid imports cannot stretch the cluster", () => {
  const old = [card("a", -2500, -2500, true), card("b", 5000, 2000, true),
    card("c", NaN, 0, true), card("d", Number.MAX_VALUE, 0, true)];
  assert.equal(restore(old), auto);
  assert.equal(restore(auto), auto);
  assert.equal(old[0].x, .5 - 2500 / width);
});

test("a nearby manual edit survives a batch of stale positions", () => {
  const moved = card("a", -40, -197.5, true);
  const result = restore([moved, card("b", 3000, 0, true), card("c", 0, 5000, true), card("d", -3000, 0, true)]);
  assert.deepEqual(result, [moved, ...auto.slice(1)]);
});

test("restoring a valid position does not shift rows at the exact minimum gap", () => {
  const row = Array.from({ length: 12 }, (_, i) => card(String(i), 0, (i - 6) * 68.6));
  const result = separateGraphNodes(row, width, width, degrees);
  for (const [i, node] of result.entries()) {
    assert.ok(Math.hypot(node.x - row[i].x, node.y - row[i].y) < 1e-10);
  }
});
