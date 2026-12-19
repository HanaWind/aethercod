import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { BookOpen } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import GooActions, { spring, type GooAction as LibraryAction } from "./GooActions";

export type { LibraryAction };
const pill = spring(260, 17);

function GooContents({ point, actions, motionEnabled, trigger, close, choose, label }: {
  point: { x: number; y: number };
  actions: LibraryAction[];
  motionEnabled: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  close: () => void;
  choose: (action: LibraryAction) => void;
  label: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const present = useIsPresent();
  useEffect(() => {
    if (!present) return;
    root.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target) && !trigger.current?.contains(event.target)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        trigger.current?.focus();
      }
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", close);
    };
  }, [close, present, trigger]);

  const routes = actions.map((_, index) => {
    const angle = index / Math.max(1, actions.length - 1) * Math.PI * .48;
    return { x: Math.cos(angle) * 138, y: Math.sin(angle) * 138 };
  });

  return (
    <div ref={root} className="library-goo-menu" role="group" aria-label={label}
      style={{ left: point.x, top: point.y }} inert={!present}>
      <GooActions actions={actions} routes={routes} motionEnabled={motionEnabled} choose={action => {
        close();
        trigger.current?.focus();
        choose(action);
      }} />
      {motionEnabled && <motion.span className="library-goo-book" aria-hidden="true" initial={{ opacity: 0, rotate: 0 }}
        animate={{ opacity: 1, rotate: 12 }} exit={{ opacity: 0, rotate: 0 }} transition={spring(320, 20)}>
        <BookOpen size={16} />
      </motion.span>}
    </div>
  );
}

export default function LibraryGooMenu({ point, trigger, ...props }: {
  point: { x: number; y: number } | null;
  trigger: RefObject<HTMLButtonElement | null>;
  actions: LibraryAction[];
  motionEnabled: boolean;
  close: () => void;
  label: string;
}) {
  const [selection, setSelection] = useState<{ point: NonNullable<typeof point>; label: string } | null>(null);
  useEffect(() => {
    if (!selection) return;
    const timeout = window.setTimeout(() => setSelection(null), 2600);
    return () => window.clearTimeout(timeout);
  }, [selection]);
  const shell = trigger.current?.closest(".app-shell");
  return shell && createPortal(
    <AnimatePresence>
      {point && <GooContents key="library-goo" point={point} trigger={trigger} {...props}
        choose={(action) => {
          if (props.motionEnabled) setSelection({ point, label: action.label });
          action.run();
        }} />}
      {!point && selection && <motion.span key="library-goo-pill" className="library-goo-pill" aria-hidden="true"
        style={{ left: selection.point.x + 18, top: selection.point.y - 16 }}
        initial={{ opacity: 0, scaleX: .2 }} animate={{ opacity: 1, scaleX: 1 }} exit={{ opacity: 0, scaleX: .85 }}
        transition={{ ...pill, delay: .22 }}>{selection.label}</motion.span>}
    </AnimatePresence>,
    shell,
  );
}
