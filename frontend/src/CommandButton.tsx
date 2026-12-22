import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring } from "framer-motion";
import { createPortal } from "react-dom";
import { modalOpen } from "./useModal";
import { Search, X } from "lucide-react";
import { menuReveal } from "./glassMotion";
import { useMotionPreferences } from "./MotionPreferences";

// Adapted from DesignBookmark's Command button (MIT).
// https://designbookmark.com/motion-src/react/command-button.tsx
const pressSpring = { stiffness: 520, damping: 34, mass: 0.6 };
const swap = { duration: 0.18, ease: [0.23, 1, 0.32, 1] } as const;

function Key({ label, held = false }: { label: string; held?: boolean }) {
  return <kbd className="command-key" data-held={held || undefined}>{label}</kbd>;
}

export default function CommandButton({
  label, placeholder, closeLabel, open, query, active, motionEnabled, onOpenChange, onQueryChange, onSubmit, children,
  variant = "graph", shortLabel, activeOption, onNavigate,
}: {
  label: string;
  placeholder: string;
  closeLabel: string;
  open: boolean;
  query: string;
  active: boolean;
  motionEnabled: boolean;
  onOpenChange: (open: boolean) => void;
  onQueryChange: (query: string) => void;
  onSubmit: () => void;
  children: ReactNode;
  variant?: "graph" | "sidebar" | "rail";
  shortLabel?: string;
  activeOption?: string;
  onNavigate?: (step: number) => void;
}) {
  const feedback = useMotionPreferences().active.feedback;
  const graph = variant === "graph";
  const rail = variant === "rail";
  const root = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const pendingClick = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  const resultsId = useId();
  const mac = /mac|iphone|ipad|ipod/i.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform,
  );
  const [held, setHeld] = useState({ modifier: false, key: false });
  const pressTarget = useMotionValue(1);
  const scale = useSpring(pressTarget, pressSpring);
  const press = (down: boolean) => pressTarget.set(down && feedback ? 0.945 : 1);
  const close = () => {
    restoreFocus.current = true;
    onOpenChange(false);
  };

  // The sidebar clips its children while collapsing. Portal the results to the
  // shell, and keep the input in that flyout only when the rail is narrow.
  const shell = root.current?.closest(".app-shell");
  useLayoutEffect(() => {
    const row = root.current?.parentElement;
    const menu = popup.current;
    if (!open || graph || !menu || !row) return;
    const align = () => {
      const bounds = row.getBoundingClientRect();
      const top = rail ? bounds.top : bounds.bottom + 6;
      menu.style.left = (rail ? bounds.right + 12 : Math.max(8, bounds.left)) + "px";
      menu.style.top = top + "px";
      menu.style.maxHeight = Math.max(0, innerHeight - top - 12) + "px";
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(row);
    window.addEventListener("resize", align);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", align);
    };
  }, [open, graph, rail]);

  useLayoutEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [open, rail]);

  useEffect(() => {
    if (!graph) return;
    const sync = (event: KeyboardEvent, down: boolean) => {
      const modifier = mac ? event.metaKey : event.ctrlKey;
      const key = event.key.toLowerCase() === "k" || event.code === "KeyK";
      setHeld((current) => {
        const next = { modifier, key: key ? down : current.key };
        return current.modifier === next.modifier && current.key === next.key ? current : next;
      });
      press(!open && modifier);
      if (!down || !modifier || !key || event.defaultPrevented || event.isComposing ||
          event.altKey || event.shiftKey || modalOpen() || (event.target instanceof Element &&
            event.target.closest("dialog, [role='dialog'], .entry-search[data-open='true'], .command-palette"))) return;
      event.preventDefault();
      if (open) input.current?.focus({ preventScroll: true });
      else if (!event.repeat) onOpenChange(true);
    };
    const onDown = (event: KeyboardEvent) => sync(event, true);
    const onUp = (event: KeyboardEvent) => sync(event, false);
    const onBlur = () => {
      setHeld({ modifier: false, key: false });
      press(false);
    };
    // The graph shortcut takes precedence over the workspace shortcut.
    document.addEventListener("keydown", onDown, true);
    document.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("keydown", onDown, true);
      document.removeEventListener("keyup", onUp, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [graph, mac, open, onOpenChange, feedback, pressTarget]);

  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null) => target instanceof Node &&
      (root.current?.contains(target) || popup.current?.contains(target));
    const onPointerDown = (event: PointerEvent) => {
      pendingClick.current = false;
      if (inside(event.target)) return;
      // A neighboring control moves as search closes. Keep its hit target
      // under the pointer until the click, including the blur in between.
      if (event.target instanceof Node && root.current?.parentElement?.contains(event.target)) {
        pendingClick.current = true;
      } else {
        onOpenChange(false);
      }
    };
    const finishClick = () => {
      if (pendingClick.current) onOpenChange(false);
      pendingClick.current = false;
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", finishClick, true);
    document.addEventListener("pointercancel", finishClick, true);
    return () => {
      pendingClick.current = false;
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", finishClick, true);
      document.removeEventListener("pointercancel", finishClick, true);
    };
  }, [open, onOpenChange]);

  const caps = (
    <span className="command-keys" aria-hidden="true">
      <Key label={mac ? "⌘" : "Ctrl"} held={held.modifier} />
      <Key label="K" held={held.key} />
    </span>
  );
  const fade = { opacity: 0 };
  const reveal = { opacity: 1, transition: motionEnabled ? { ...swap, delay: .04 } : { duration: 0 } };
  const exit = { opacity: 0, transition: { duration: motionEnabled ? .1 : 0 } };
  const field = (
    <motion.div key="field" className="command-field" initial={motionEnabled ? fade : false} animate={reveal} exit={exit}>
      <Search size={14} aria-hidden="true" />
      <input ref={input} type="search" value={query} aria-label={label} placeholder={placeholder}
        role={graph ? undefined : "combobox"} aria-expanded={graph ? undefined : true}
        aria-autocomplete={graph ? undefined : "list"} aria-controls={graph ? resultsId : "entry-results"}
        aria-activedescendant={activeOption} autoComplete="off"
        onChange={event => onQueryChange(event.target.value)}
        onKeyDown={event => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSubmit();
        }} />
      <button type="button" className="command-close" aria-label={closeLabel} title={closeLabel} onClick={close}>
        <Key label="Esc" /><X size={14} aria-hidden="true" />
      </button>
    </motion.div>
  );

  const results = (
    <AnimatePresence>
      {open && (
        <motion.div ref={popup} id={resultsId} className={graph ? "graph-filter-menu glass-menu" : "command-palette glass-menu"}
          {...menuReveal(motionEnabled)}
          onClick={event => {
            if (graph && event.target instanceof Element && event.target.closest("button"))
              input.current?.focus({ preventScroll: true });
          }}>
          {rail && field}
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div ref={root} className={`command-wrap ${graph ? "graph-filter-wrap" : "entry-search"}`}
      data-open={open} data-active={active}
      onBlur={event => {
        if (open && !pendingClick.current && event.relatedTarget && !root.current?.contains(event.relatedTarget)
            && !popup.current?.contains(event.relatedTarget)) onOpenChange(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          close();
          return;
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        if (onNavigate) {
          event.preventDefault();
          onNavigate(event.key === "ArrowDown" ? 1 : -1);
          return;
        }
        const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(".graph-filter-result"));
        if (!options.length) return;
        event.preventDefault();
        const index = options.findIndex((option) => option === event.target);
        const next = event.key === "ArrowDown" ? index + 1 : index < 0 ? options.length - 1 : index - 1;
        (options[next] ?? input.current)?.focus();
      }}>
      <motion.div className="command-surface" style={{ scale }}
        onPointerDown={() => { if (!open) press(true); }}
        onPointerUp={() => press(false)}
        onPointerLeave={() => press(false)}
        onPointerCancel={() => press(false)}>
        <AnimatePresence initial={false} mode="popLayout">
          {open && !rail ? field : (
            <motion.button key="trigger" ref={trigger} className="command-trigger" type="button"
              aria-label={label} title={graph ? placeholder : label} aria-expanded={open}
              aria-controls={open ? resultsId : undefined}
              aria-keyshortcuts={graph ? (mac ? "Meta+K" : "Control+K") : undefined}
              onClick={() => onOpenChange(!open)} initial={motionEnabled ? fade : false} animate={reveal} exit={exit}>
              {graph ? (
                <><Search size={14} aria-hidden="true" /><span className="command-label">{placeholder}</span>{caps}</>
              ) : (
                <>
                  <span className="sidebar-nav-icon" aria-hidden="true"><Search size={16} /></span>
                  {!rail && <span className="sidebar-action-label">{shortLabel}</span>}
                </>
              )}
            </motion.button>
          )}
        </AnimatePresence>
      </motion.div>
      {graph ? results : shell && createPortal(results, shell)}
    </div>
  );
}
