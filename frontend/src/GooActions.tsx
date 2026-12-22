import { motion, motionValue, useIsPresent, type Transition } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useMotionPreferences } from "./MotionPreferences";

export type GooAction = { label: string; icon: LucideIcon; run: () => void; disabled?: boolean; danger?: boolean };
type Spring = { type: "spring"; stiffness: number; damping: number };
export const spring = (stiffness: number, damping: number): Spring => ({ type: "spring", stiffness, damping });
const defaultOpening = spring(230, 15);
const closing = spring(520, 34);
const release = spring(300, 12);
const stagger = .045;

// Keep the filtered blobs behind the icons so text and glyphs stay sharp.
export default function GooActions({ actions, routes, motionEnabled, radial = false, opening = defaultOpening, choose }: {
  actions: GooAction[];
  routes: { x: number; y: number }[];
  motionEnabled: boolean;
  radial?: boolean;
  opening?: Spring;
  choose: (action: GooAction) => void;
}) {
  const filter = useId();
  const { active } = useMotionPreferences();
  const present = useIsPresent();
  const [offsets] = useState(() => actions.map(() => ({ x: motionValue(0), y: motionValue(0) })));
  const dragged = useRef(false);
  const transition = (index: number, out: boolean): Transition => motionEnabled
    ? { ...(out ? opening : closing), delay: stagger * (out ? index : (actions.length - 1 - index) * .66) }
    : { duration: 0 };
  const home = { x: 0, y: 0, scale: .5 };
  const filterSize = radial ? {
    width: 64 + 2 * Math.max(...routes.map(route => Math.abs(route.x))),
    height: 64 + 2 * Math.max(...routes.map(route => Math.abs(route.y))),
  } : {
    width: 64 + Math.max(0, ...routes.map(route => route.x)),
    height: 64 + Math.max(0, ...routes.map(route => route.y)),
  };

  return (
    <>
      <svg className="library-goo-defs" width="0" height="0" aria-hidden="true">
        <filter id={filter} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="10" result="blurred" />
          <feColorMatrix in="blurred" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -10" result="joined" />
          <feComposite in="SourceGraphic" in2="joined" operator="atop" />
        </filter>
      </svg>
      <div className="library-goo-blobs" style={{ ...filterSize, filter: motionEnabled ? `url(#${filter})` : undefined }} aria-hidden="true">
        {routes.map((route, index) => (
          <motion.span key={actions[index].label} className="library-goo-blob-position" initial={home}
            animate={{ ...route, scale: 1, transition: transition(index, true) }}
            exit={{ ...home, transition: transition(index, false) }}>
            <motion.span className="library-goo-blob" style={offsets[index]} />
          </motion.span>
        ))}
      </div>
      {actions.map((action, index) => (
        <motion.div key={action.label} className="library-goo-action-position" initial={{ ...home, opacity: 0 }}
          animate={{ ...routes[index], scale: 1, opacity: 1, transition: transition(index, true) }}
          exit={{ ...home, opacity: 0, transition: transition(index, false) }}>
          <motion.button type="button" className="library-goo-action" disabled={action.disabled}
            role={radial ? "menuitem" : undefined} data-danger={action.danger || undefined}
            aria-label={action.label} title={action.label} style={offsets[index]}
            drag={!radial && motionEnabled && present && !action.disabled ? "y" : false} dragMomentum={false} dragElastic={.45}
            dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
            dragTransition={{ bounceStiffness: release.stiffness, bounceDamping: release.damping }}
            onPointerDown={() => { dragged.current = false; }}
            onDragStart={() => { dragged.current = true; }}
            whileHover={active.feedback ? { scale: 1.14, transition: spring(500, 18) } : undefined}
            whileTap={active.feedback ? { scale: .92 } : undefined}
            onClick={(event) => {
              if (dragged.current && event.detail) return;
              choose(action);
            }}>
            <action.icon size={18} aria-hidden="true" />
          </motion.button>
        </motion.div>
      ))}
    </>
  );
}
