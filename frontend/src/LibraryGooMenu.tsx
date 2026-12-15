import { AnimatePresence, motion, motionValue, useIsPresent, type Transition } from "framer-motion";
import { BookOpen, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

export type LibraryAction = { label: string; icon: LucideIcon; run: () => void; disabled?: boolean };
type Spring = { type: "spring"; stiffness: number; damping: number };
const spring = (stiffness: number, damping: number): Spring => ({ type: "spring", stiffness, damping });
const opening = spring(230, 15);
const closing = spring(520, 34);
const release = spring(300, 12);
const pill = spring(260, 17);
const stagger = .045;

function GooContents({ point, actions, motionEnabled, trigger, close, choose, label }: {
  point: { x: number; y: number };
  actions: LibraryAction[];
  motionEnabled: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  close: () => void;
  choose: (action: LibraryAction) => void;
  label: string;
}) {
  const filter = useId();
  const root = useRef<HTMLDivElement>(null);
  const present = useIsPresent();
  const [offsets] = useState(() => actions.map(() => ({ x: motionValue(0), y: motionValue(0) })));
  const dragged = useRef(false);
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
  const transition = (index: number, out: boolean): Transition => motionEnabled
    ? { ...(out ? opening : closing), delay: stagger * (out ? index : (actions.length - 1 - index) * .66) }
    : { duration: 0 };
  const home = { x: 0, y: 0, scale: .5 };

  return (
    <div ref={root} className="library-goo-menu" role="group" aria-label={label}
      style={{ left: point.x, top: point.y }} inert={!present}>
      <svg className="library-goo-defs" width="0" height="0" aria-hidden="true">
        <filter id={filter} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="10" result="blurred" />
          <feColorMatrix in="blurred" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -10" result="joined" />
          <feComposite in="SourceGraphic" in2="joined" operator="atop" />
        </filter>
      </svg>
      <div className="library-goo-blobs" style={{ filter: motionEnabled ? `url(#${filter})` : undefined }} aria-hidden="true">
        {routes.map((route, index) => (
          <motion.span key={actions[index].label} className="library-goo-blob-position" initial={home}
            animate={{ ...route, scale: 1, transition: transition(index, true) }}
            exit={{ ...home, transition: transition(index, false) }}>
            <motion.span className="library-goo-blob" style={offsets[index]} />
          </motion.span>
        ))}
        {motionEnabled && <motion.span className="library-goo-blob library-goo-origin" initial={{ opacity: 0 }}
          animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { delay: .18, duration: .16 } }} />}
      </div>
      {actions.map((action, index) => (
        <motion.div key={action.label} className="library-goo-action-position" initial={{ ...home, opacity: 0 }}
          animate={{ ...routes[index], scale: 1, opacity: 1, transition: transition(index, true) }}
          exit={{ ...home, opacity: 0, transition: transition(index, false) }}>
          <motion.button type="button" className="library-goo-action" disabled={action.disabled}
            aria-label={action.label} title={action.label} style={offsets[index]}
            drag={motionEnabled && present && !action.disabled} dragMomentum={false} dragElastic={.45}
            dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
            dragTransition={{ bounceStiffness: release.stiffness, bounceDamping: release.damping }}
            onPointerDown={() => { dragged.current = false; }}
            onDragStart={() => { dragged.current = true; }}
            whileHover={motionEnabled ? { scale: 1.14, transition: spring(500, 18) } : undefined}
            whileTap={motionEnabled ? { scale: .92 } : undefined}
            onClick={(event) => {
              if (dragged.current && event.detail) return;
              close();
              trigger.current?.focus();
              choose(action);
            }}>
            <action.icon size={18} aria-hidden="true" />
          </motion.button>
        </motion.div>
      ))}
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
