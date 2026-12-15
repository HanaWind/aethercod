import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring } from "framer-motion";
import { modalOpen } from "./useModal";
import { Search } from "lucide-react";

// Adapted from DesignBookmark's Command button (MIT).
// https://designbookmark.com/motion-src/react/command-button.tsx
const pressSpring = { stiffness: 520, damping: 34, mass: 0.6 };
// The reference's default bounce of 30 yields damping 28.
const openSpring = { type: "spring", stiffness: 300, damping: 28 } as const;
const swap = { duration: 0.18, ease: [0.23, 1, 0.32, 1] } as const;
const openWidth = 300;

function Key({ label, held = false }: { label: string; held?: boolean }) {
  return <kbd className="command-key" data-held={held || undefined}>{label}</kbd>;
}

export default function CommandButton({
  label, placeholder, open, query, active, motionEnabled, onOpenChange, onQueryChange, onSubmit, children,
}: {
  label: string;
  placeholder: string;
  open: boolean;
  query: string;
  active: boolean;
  motionEnabled: boolean;
  onOpenChange: (open: boolean) => void;
  onQueryChange: (query: string) => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  const resultsId = useId();
  const mac = /mac|iphone|ipad|ipod/i.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform,
  );
  const [held, setHeld] = useState({ modifier: false, key: false });
  const [field, setField] = useState({ left: 0, width: openWidth });
  const pressTarget = useMotionValue(1);
  const scale = useSpring(pressTarget, pressSpring);
  const press = (down: boolean) => pressTarget.set(down && motionEnabled ? 0.97 : 1);

  useLayoutEffect(() => {
    const element = root.current;
    const toolbar = element?.closest(".graph-toolbar");
    if (!element || !toolbar) return;
    const measure = () => {
      const button = element.getBoundingClientRect();
      const bounds = toolbar.getBoundingClientRect();
      const width = Math.min(openWidth, bounds.width - 16);
      const inline = getComputedStyle(element).getPropertyValue("--command-inline").trim() === "1";
      const left = inline ? 0 : Math.max(bounds.left + 8, Math.min(button.left, bounds.right - width - 8)) - button.left;
      setField((current) => current.left === left && current.width === width ? current : { left, width });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    observer.observe(element.parentElement ?? element);
    observer.observe(element);
    return () => observer.disconnect();
  }, [label, open]);

  useLayoutEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    const sync = (event: KeyboardEvent, down: boolean) => {
      const modifier = mac ? event.metaKey : event.ctrlKey;
      const key = event.key.toLowerCase() === "k" || event.code === "KeyK";
      setHeld((current) => {
        const next = { modifier, key: key ? down : current.key };
        return current.modifier === next.modifier && current.key === next.key ? current : next;
      });
      press(!open && (modifier || (down && key)));
      if (!down || !modifier || !key || event.defaultPrevented || event.isComposing ||
          event.altKey || event.shiftKey || modalOpen() || (event.target instanceof Element && event.target.closest("dialog, [role='dialog']"))) return;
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
    // Claim the graph shortcut before the workspace's bubble-phase palette shortcut.
    document.addEventListener("keydown", onDown, true);
    document.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("keydown", onDown, true);
      document.removeEventListener("keyup", onUp, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [mac, open, onOpenChange, motionEnabled, pressTarget]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, onOpenChange]);

  const caps = (pressed: boolean) => (
    <span className="command-keys" aria-hidden="true">
      <Key label={mac ? "⌘" : "Ctrl"} held={pressed && held.modifier} />
      <Key label="K" held={pressed && held.key} />
    </span>
  );
  const fade = motionEnabled ? { opacity: 0, filter: "blur(4px)" } : { opacity: 1 };
  const reveal = { opacity: 1, filter: "blur(0px)", transition: motionEnabled ? { ...swap, delay: 0.06 } : { duration: 0 } };
  const exit = { ...fade, transition: motionEnabled ? swap : { duration: 0 } };

  return (
    <div ref={root} className="graph-filter-wrap" data-open={open} data-active={active}
      style={{ "--command-open-width": `${openWidth}px` } as CSSProperties}
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onOpenChange(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        event.preventDefault();
        restoreFocus.current = true;
        onOpenChange(false);
      }}>
      <span className="command-trigger command-sizer" aria-hidden="true">
        <Search size={14} /><span className="command-label">{placeholder}</span>{caps(false)}
      </span>
      <motion.div className="command-surface" layout
        style={{ left: open ? field.left : 0, width: open ? field.width : "100%", scale }}
        transition={{ layout: motionEnabled ? openSpring : { duration: 0 } }}
        onPointerDown={() => { if (!open) press(true); }}
        onPointerUp={() => press(false)}
        onPointerLeave={() => press(false)}
        onPointerCancel={() => press(false)}>
        <AnimatePresence initial={false} mode="popLayout">
          {open ? (
            <motion.div key="field" className="command-field" initial={fade} animate={reveal} exit={exit}>
              <Search size={14} aria-hidden="true" />
              <input ref={input} type="search" value={query} aria-label={label} placeholder={placeholder} aria-controls={resultsId}
                onChange={(event) => onQueryChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  onSubmit();
                }} />
              <span aria-hidden="true"><Key label="Esc" /></span>
            </motion.div>
          ) : (
            <motion.button key="trigger" ref={trigger} className="command-trigger" type="button"
              aria-label={label} title={placeholder} aria-expanded={false}
              aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
              onClick={() => onOpenChange(true)} initial={fade} animate={reveal} exit={exit}>
              <Search size={14} aria-hidden="true" /><span className="command-label">{placeholder}</span>{caps(true)}
            </motion.button>
          )}
        </AnimatePresence>
      </motion.div>
      {open && (
        <div id={resultsId} className="graph-filter-menu glass-menu" style={{ left: field.left, width: field.width }}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("button")) input.current?.focus({ preventScroll: true });
          }}>
          {children}
        </div>
      )}
    </div>
  );
}
