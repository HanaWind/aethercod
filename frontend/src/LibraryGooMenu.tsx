import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import GooActions, { spring, type GooAction as LibraryAction } from "./GooActions";

export type { LibraryAction };
type Point = { x: number; y: number };
const pill = spring(260, 17);
const compactOpening = spring(230, 22);

function placeMenu(trigger: HTMLButtonElement, toolbar: Element | null, content: Element | null,
  point: Point, count: number) {
  const zoom = trigger.currentCSSZoom || 1;
  const rail = trigger.closest(".sidebar")?.getBoundingClientRect();
  const left = (rail?.right ?? point.x * 2) / zoom;
  const top = (toolbar?.getBoundingClientRect().bottom ?? point.y + 24 * zoom) / zoom;
  const step = 56;
  const span = Math.max(0, count - 1) * step;
  // Keep the entire column, including focus rings and spring travel, below
  // the toolbar. At high zoom scale it as one unit so no item wraps or clips.
  const margin = 28;
  const height = Math.max(0, window.innerHeight / zoom - top);
  const compact = height < 2 * margin + span * 1.2;
  // Use the existing document gutter, without moving the editor when opening a menu.
  const gutter = content?.getClientRects().length
    ? content.getBoundingClientRect().left / zoom + parseFloat(getComputedStyle(content).paddingLeft) - left
    : Infinity;
  const scale = Math.min(1, Math.max(.6, gutter / 48), height / (2 * margin + span * (compact ? 1.05 : 1.2)));
  const x = left + Math.min(margin * scale, Math.max(24 * scale, gutter / 2));
  const y = top + margin * scale;
  const routes = Array.from({ length: count }, (_, index) => ({ x: 0, y: index * step }));
  return { x, y, routes, compact, scale, hint: { x: left + 8, y: top + 8 } };
}

function GooContents({ point, actions, motionEnabled, trigger, close, choose, label }: {
  point: Point;
  actions: LibraryAction[];
  motionEnabled: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  close: () => void;
  choose: (action: LibraryAction, hint: Point) => void;
  label: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const present = useIsPresent();
  const [placement, setPlacement] = useState<ReturnType<typeof placeMenu>>();
  useLayoutEffect(() => {
    const button = trigger.current;
    if (!present || !button) return;
    const main = button.closest(".workspace")?.querySelector(".main-panel");
    const toolbar = main?.querySelector("header") ?? null;
    const content = main?.querySelector(".document-content") ?? null;
    const align = () => setPlacement(placeMenu(button, toolbar, content, point, actions.length));
    align();
    const observer = new ResizeObserver(align);
    observer.observe(button);
    if (toolbar) observer.observe(toolbar);
    if (content) observer.observe(content);
    window.addEventListener("resize", align);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", align);
    };
  }, [actions.length, point, present, trigger]);

  const ready = Boolean(placement);
  useEffect(() => {
    if (!present || !ready) return;
    root.current?.querySelector<HTMLButtonElement>("button:enabled")?.focus({ preventScroll: true });
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target) && !trigger.current?.contains(event.target)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        trigger.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("focusin", outside);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", close);
    };
  }, [close, present, ready, trigger]);

  if (!placement) return null;
  return (
    <div ref={root} className="library-goo-menu" role="group" aria-label={label}
      style={{ left: placement.x, top: placement.y, scale: placement.scale,
        fontSize: Math.max(18, 15 / Math.max(.6, placement.scale)) }} inert={!present}
      onKeyDown={event => {
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"));
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const next: Record<string, number> = { ArrowDown: index + 1, ArrowRight: index + 1,
          ArrowUp: index - 1, ArrowLeft: index - 1, Home: 0, End: items.length - 1 };
        if (!items.length || !Object.hasOwn(next, event.key)) return;
        event.preventDefault();
        items[(next[event.key] + items.length) % items.length].focus({ preventScroll: true });
      }}>
      <GooActions actions={actions} routes={placement.routes} motionEnabled={motionEnabled}
        opening={placement.compact ? compactOpening : undefined}
        choose={action => {
          close();
          trigger.current?.focus({ preventScroll: true });
          choose(action, placement.hint);
        }} />
    </div>
  );
}

export default function LibraryGooMenu({ point, trigger, ...props }: {
  point: Point | null;
  trigger: RefObject<HTMLButtonElement | null>;
  actions: LibraryAction[];
  motionEnabled: boolean;
  close: () => void;
  label: string;
}) {
  const [selection, setSelection] = useState<{ point: Point; label: string } | null>(null);
  useEffect(() => {
    if (!selection) return;
    const timeout = window.setTimeout(() => setSelection(null), 2600);
    return () => window.clearTimeout(timeout);
  }, [selection]);
  const shell = trigger.current?.closest(".app-shell");
  return shell && createPortal(
    <AnimatePresence>
      {point && <GooContents key="library-goo" point={point} trigger={trigger} {...props}
        choose={(action, hint) => {
          if (props.motionEnabled) setSelection({ point: hint, label: action.label });
          action.run();
        }} />}
      {!point && selection && <motion.span key="library-goo-pill" className="library-goo-pill" aria-hidden="true"
        style={{ left: selection.point.x, top: selection.point.y }}
        initial={{ opacity: 0, scaleX: .2 }} animate={{ opacity: 1, scaleX: 1 }} exit={{ opacity: 0, scaleX: .85 }}
        transition={{ ...pill, delay: .22 }}>{selection.label}</motion.span>}
    </AnimatePresence>,
    shell,
  );
}
