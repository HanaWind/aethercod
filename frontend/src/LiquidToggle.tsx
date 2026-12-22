import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { animate, motion, useMotionValue, useSpring, useTransform, useVelocity } from "framer-motion";
import { Moon, Sun } from "lucide-react";

// Adapted from Bencho's Liquid toggle (MIT), https://bencho.dev/licence.
/* ══ Liquid ═══════════════════════════════════════════════
   Three metaball studies: a toggle, a reorderable list, and
   a create menu.

   RECONSTRUCTED. The original file was destroyed; this is
   rebuilt against the surviving stylesheet, which specifies
   the geometry, the layering and the timing exactly. The
   behaviour matches what index.css and the catalog demos
   require. The original's internal reasoning is not
   recoverable and is not reproduced here.

   ── the shared constraint ───────────────────────────────
   Everything on a filtered layer must be OPAQUE. The goo
   filter thresholds alpha, so a translucent fill under it
   disappears. That is why each of these has two layers: an
   opaque blob layer that carries the filter, and an unfiltered
   layer above it carrying the text — antialiased type would
   be eaten by the same threshold. */

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ══ 1 · Toggle ═══════════════════════════════════════════
   Two blobs, not one. The thumb crosses at once and a smaller
   drop follows it late, so for most of the crossing the pair
   is stretched into a single waisted capsule. They must stay
   OVERLAPPED — a goo bridge across a real gap comes out thin
   and reads as two blobs and a thread. */

const TRACK = 50;
/* ── the droplet, and the air round it ─────────────────────
   36 in a 46 track, so five pixels of track show all the way
   round. It was 40 with three, which is a thumb pressed into
   its slot; five is a droplet sitting in one.

   PAD is the same five, and it has to be: the inset at the
   ends and the inset above and below are the same gap seen
   twice, and at 40/4 they were 3 and 4 — near enough to look
   like a mistake rather than a decision.

   The size is handed to the stylesheet as `--liq-thumb`
   rather than written there as well. The travel maths needs
   it and so does the circle, and two copies of a number that
   must agree is one copy too many. */
const THUMB = 20;
const PAD = 3;

/* the two ends of the thumb's travel, and the line between */
const SHUT_X = PAD;
const OPEN_X = TRACK - THUMB - PAD;
const MID_X = (SHUT_X + OPEN_X) / 2;
// Match the original stretch at the same fraction of travel per second.
const STRETCH_VELOCITY = 600 * ((OPEN_X - SHUT_X) / (92 - 46));

/* 23 is half of the 46px track — the pill it already is. The
   thumb stays round whatever this says: it is a droplet, and
   the whole component is about liquid. */

export default function LiquidToggle({
  checked,
  onCheckedChange,
  label,
  title,
  motionEnabled,
  /* how much the droplet lengthens into its own travel,
     0..100 — the dragging ball's knob, and the same idea */
  stretch = 36,
  /* how fast it crosses, 0..100 */
  speed = 50,
}: {
  checked: boolean;
  onCheckedChange: (dark: boolean) => void;
  label: string;
  title: string;
  motionEnabled: boolean;
  stretch?: number;
  speed?: number;
}) {
  /* held, so the settling spring knows to keep out of the way
     while a finger owns the thumb */
  const [held, setHeld] = useState(false);
  /* the pointer is over the switch. State and not `:hover`,
     because what it drives is a spring in the same transform
     the position lives in — see the note on `swell`. */
  const [hot, setHot] = useState(false);
  /* ── NO GOO. There is nothing left for it to merge. ──────
     The filter existed to fuse the thumb with the straggler
     running behind it: blur everything, then threshold the
     alpha, and two overlapping circles come out as one waisted
     capsule. With the straggler gone it had one circle to
     work on, and a blur-then-threshold pass over a single
     round shape cannot improve it — it can only soften the
     edge, which is exactly what it was doing. That is the
     answer to "why does the dot look low definition": it was
     being rasterised, blurred nine pixels and re-cut at a
     contrast of 19, every frame, for no gain.

     A plain DOM circle with a border-radius is drawn by the
     browser at device resolution and stays crisp at any zoom
     the wall or the canvas asks for. The stretch is a CSS
     transform now rather than a deformation the filter had to
     carry, so nothing here needs the pass. */
  const grip = useRef<{ id: number; scale: number; grab: number | null; moved: boolean; dark: boolean } | null>(null);
  const suppressClick = useRef(false);

  /* ── ONE POSITION, WRITTEN TWO WAYS ──────────────────────
     The thumb's x is a motion value rather than a prop, which
     is what lets a finger and a spring both drive it without
     one of them having to know about the other: a drag writes
     it directly, a release animates it, and nothing re-renders
     either way. */
  const x = useMotionValue(checked ? OPEN_X : SHUT_X);

  /* ── ONE BODY. STRETCH, NOT A TRAIL. ─────────────────────
     Area is kept: scaleY is 1/scaleX, so the thumb is the same
     amount of droplet whatever it is doing. */
  const vel = useVelocity(x);
  const eased = useSpring(vel, { stiffness: 380, damping: 34, mass: 0.6 });
  const lengthen = (v: number) =>
    1 + Math.min(0.4, Math.abs(v) / STRETCH_VELOCITY) * (clamp(stretch, 0, 100) / 100);

  /* ── the hover swell goes in the SAME transform ────────── */
  const swell = useSpring(hot && motionEnabled ? 1.035 : 1, {
    stiffness: 380,
    damping: 34,
    mass: 0.6,
  });
  const wide = useTransform([eased, swell], ([v, s]: number[]) => lengthen(v) * s);
  const tall = useTransform([eased, swell], ([v, s]: number[]) => s / lengthen(v));
  const iconWidth = useTransform(wide, (value) => 1 / value);
  const iconHeight = useTransform(tall, (value) => 1 / value);

  /* ── how the thumb lands when it is let go ─────────────── */
  const settle = useMemo(
    () => ({
      type: "spring" as const,
      stiffness: 170 - (50 - speed) * 1.1,
      damping: 21.5,
      mass: 0.9,
    }),
    [speed],
  );

  useLayoutEffect(() => {
    if (held) return;
    const target = checked ? OPEN_X : SHUT_X;
    if (!motionEnabled) {
      x.jump(target);
    } else if (x.get() !== target) {
      const run = animate(x, target, settle);
      return () => run.stop();
    }
  }, [checked, held, motionEnabled, x, settle]);

  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0 || grip.current) return;
    /* ── NO OFFSET YET. It is taken at the first MOVE. ────── */
    const scale = event.currentTarget.getBoundingClientRect().width / TRACK || 1;
    grip.current = { id: event.pointerId, scale, grab: null, moved: false, dark: checked };
    suppressClick.current = false;
    x.stop();
    setHeld(true);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* not live */ }
  };

  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const g = grip.current;
    if (!g || g.id !== event.pointerId) return;
    const at = event.clientX / g.scale;
    if (g.grab === null) {
      g.grab = at - x.get();
      return;
    }
    const next = clamp(at - g.grab, SHUT_X, OPEN_X);
    if (Math.abs(next - x.get()) > 0.4) g.moved = true;
    x.set(next);
    const past = next > MID_X;
    if (g.moved && past !== g.dark) {
      g.dark = past;
      onCheckedChange(past);
    }
  };

  const up = (event: PointerEvent<HTMLButtonElement>) => {
    const g = grip.current;
    if (!g || g.id !== event.pointerId) return;
    grip.current = null;
    suppressClick.current = g.moved;
    // The browser releases pointer capture after pointerup or pointercancel.
    setHeld(false);
  };

  return (
    <button
      type="button"
      className="liq-sw no-drag"
      style={{ "--liq-track": `${TRACK}px`, "--liq-thumb": `${THUMB}px`, "--liq-pad": `${PAD}px` } as CSSProperties}
      data-on={checked}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onPointerEnter={(event) => setHot(event.pointerType === "mouse")}
      onPointerLeave={() => setHot(false)}
      onClick={(event) => {
        const dragged = suppressClick.current && event.detail > 0;
        suppressClick.current = false;
        if (!dragged) onCheckedChange(!checked);
      }}
    >
      <span className="liq-sw-blobs" aria-hidden="true">
        <motion.span className="liq-thumb" style={{ x, scaleX: motionEnabled ? wide : 1, scaleY: motionEnabled ? tall : 1 }}>
          <motion.span className="liq-icon" style={{ scaleX: motionEnabled ? iconWidth : 1, scaleY: motionEnabled ? iconHeight : 1 }}>
            <Sun size={13} className="liq-sun" />
            <Moon size={13} className="liq-moon" />
          </motion.span>
        </motion.span>
      </span>
    </button>
  );
}
