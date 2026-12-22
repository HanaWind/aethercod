import { AnimatePresence, useIsPresent } from "framer-motion";
import { BookOpen, Network, Trash2 } from "lucide-react";
import { useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import type { GraphNode } from "./api";
import GooActions, { type GooAction } from "./GooActions";
import type { GraphScene } from "./graphScene";
import { translate, type Language } from "./i18n";

export type NodeMenuHandle = { open: (node: GraphNode, trigger: HTMLButtonElement) => void };
type Target = { node: GraphNode; trigger: HTMLButtonElement };
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(x, high));

// The graph is clipped and zoomable. Work in screen pixels, using the part of
// the node still visible, and reserve room for both hover and spring overshoot.
function placeActions(node: DOMRect, canvas: DOMRect, zoom: number) {
  const margin = 28;
  const overshoot = 1.2;
  const width = canvas.width / zoom, height = canvas.height / zoom;
  const x = clamp(((Math.max(node.left, canvas.left) + Math.min(node.right, canvas.right)) / 2 - canvas.left) / zoom,
    margin, width - margin);
  const y = clamp(((Math.max(node.top, canvas.top) + Math.min(node.bottom, canvas.bottom)) / 2 - canvas.top) / zoom,
    margin, height - margin);
  const left = (x - margin) / overshoot, right = (width - x - margin) / overshoot;
  const top = (y - margin) / overshoot, bottom = (height - y - margin) / overshoot;
  const dx = Math.max(78, node.width / zoom / 2 + 34), dy = Math.max(78, node.height / zoom / 2 + 34);
  const inwardX = right > left ? dx : -dx;
  const inwardY = bottom > top ? dy : -dy;
  const sideRoom = Math.max(left, right) >= dx;
  const verticalRoom = Math.max(top, bottom) >= dy;
  let routes;
  if (Math.min(left, right) >= dx && verticalRoom) {
    // Full triangle in the interior, inward-facing arc at the top or bottom.
    const full = Math.min(top, bottom) >= dy;
    const sideY = full ? dy * .46 : inwardY * .17;
    routes = [{ x: 0, y: full ? -dy : inwardY }, { x: dx, y: sideY }, { x: -dx, y: sideY }];
  } else if (sideRoom && Math.min(top, bottom) >= dy) {
    routes = [{ x: 0, y: -dy }, { x: inwardX, y: 0 }, { x: 0, y: dy }];
  } else if (sideRoom && verticalRoom) {
    routes = [{ x: 0, y: inwardY }, { x: inwardX * .84, y: inwardY * .84 }, { x: inwardX, y: 0 }];
  } else {
    // At maximum zoom the card itself can be wider than the viewport.
    const spacing = Math.min(62, (left + right) / 2);
    const mid = clamp(0, spacing - left, right - spacing);
    const rise = clamp(inwardY + Math.sign(inwardY) * 22, -top, bottom);
    const sideY = rise - Math.sign(rise) * 14;
    routes = [{ x: mid, y: rise }, { x: mid + spacing, y: sideY }, { x: mid - spacing, y: sideY }];
  }
  return { x, y, routes };
}

function Menu({ target, scene, actions, close, motionEnabled }: {
  target: Target;
  scene: GraphScene;
  actions: GooAction[];
  close: () => void;
  motionEnabled: boolean;
}) {
  const present = useIsPresent();
  const menu = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<ReturnType<typeof placeActions>>();
  const { node, trigger } = target;

  useLayoutEffect(() => {
    const root = menu.current;
    const canvas = root?.parentElement;
    const anchor = scene.getPoint(node.id)?.element;
    if (!present || !root || !canvas || !anchor) return;
    const align = () => setPlacement(placeActions(
      anchor.getBoundingClientRect(), canvas.getBoundingClientRect(), canvas.currentCSSZoom || 1,
    ));
    align();
    scene.setMenuTarget(node.id);
    // If a layout change was still finishing, follow the card as it settles.
    const observer = new MutationObserver(align);
    observer.observe(anchor, { attributes: true, attributeFilter: ["style"] });
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.contains(event.target)) close();
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("focusin", outside);
    window.addEventListener("resize", close);
    window.addEventListener("wheel", close, true);
    window.addEventListener("blur", close);
    return () => {
      scene.setMenuTarget("");
      observer.disconnect();
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("focusin", outside);
      window.removeEventListener("resize", close);
      window.removeEventListener("wheel", close, true);
      window.removeEventListener("blur", close);
    };
  }, [present, scene, node.id, close]);

  const placed = Boolean(placement);
  useLayoutEffect(() => {
    if (placed && present) menu.current?.querySelector<HTMLButtonElement>("button:enabled")?.focus({ preventScroll: true });
  }, [placed, present]);

  return (
    <div ref={menu} className="library-goo-menu graph-node-menu" role="menu" aria-label={node.name}
      style={{ left: placement?.x, top: placement?.y,
        "--node-color": scene.getPoint(node.id)?.color ?? node.color } as CSSProperties} inert={!present}
      onContextMenu={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === "Escape" || event.key === "Tab") {
          if (event.key === "Escape") event.preventDefault();
          event.stopPropagation();
          close();
          trigger.focus({ preventScroll: true });
          return;
        }
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"));
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
        buttons[(index + step + buttons.length) % buttons.length]?.focus({ preventScroll: true });
      }}>
      {placement && <GooActions radial actions={actions} routes={placement.routes} motionEnabled={motionEnabled}
        choose={action => { close(); action.run(); }} />}
    </div>
  );
}

// Keep opening and closing this transient overlay independent of the graph tree.
export default function GraphNodeMenu({ ref, scene, language, motionEnabled, writable, onGraph, onSelect, onDelete }: {
  ref: Ref<NodeMenuHandle>;
  scene: GraphScene;
  language: Language;
  motionEnabled: boolean;
  writable: boolean;
  onGraph: (id: string) => void;
  onSelect: (id: string) => void;
  onDelete: (id: string, name: string) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const close = useCallback(() => setTarget(null), []);
  useImperativeHandle(ref, () => ({ open: (node, trigger) => setTarget({ node, trigger }) }), []);
  const t = (key: string) => translate(language, key);
  return (
    <AnimatePresence>
      {target && <Menu key={target.node.id} target={target} scene={scene} motionEnabled={motionEnabled}
        close={close} actions={[
          { label: t("显示关联图谱"), icon: Network, run: () => onGraph(target.node.id) },
          { label: t("打开词条"), icon: BookOpen, run: () => onSelect(target.node.id) },
          { label: t("删除词条"), icon: Trash2, disabled: !writable, danger: true,
            run: () => onDelete(target.node.id, target.node.name) },
        ]} />}
    </AnimatePresence>
  );
}
