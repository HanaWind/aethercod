import { useEffect, useRef } from "react";
import "./weightWave.css";

const LIGHT_WEIGHT = 300;
const BOLD_WEIGHT = 820;
const WAVE_SPREAD = 0.13;
const SWEEP_DURATION = 4.6;
const SUBSTEPS = 4;

function createSpring(initial: number, stiffness: number, damping: number) {
  return { value: initial, target: initial, velocity: 0, stiffness, damping };
}

function advance(spring: ReturnType<typeof createSpring>, dt: number) {
  const force = spring.stiffness * (spring.target - spring.value) - spring.damping * spring.velocity;
  spring.velocity += force * dt;
  spring.value += spring.velocity * dt;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function WeightWave({ text, motionEnabled }: { text: string; motionEnabled: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const element = heading.current;
    if (!element || !motionEnabled) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Weight Wave uses its own spring settings and the shared engine's four substeps.
    const peak = createSpring(-0.2, 150, 22);
    const letters = Array.from(element.querySelectorAll<HTMLSpanElement>(".weight-wave-letter"), (letter) => ({
      letter,
      weight: createSpring(LIGHT_WEIGHT, 260, 22),
    }));
    let pointerInside = false;
    let idleTime = 0;
    let lastFrame = performance.now();
    let animation = 0;

    const trackPointer = (event: PointerEvent) => {
      if (reducedMotion.matches || event.pointerType === "touch") return;
      const bounds = element.getBoundingClientRect();
      if (!bounds.width) return;
      pointerInside = true;
      peak.target = (event.clientX - bounds.left) / bounds.width;
    };
    const resumeSweep = () => {
      pointerInside = false;
      idleTime = 0;
    };
    const animate = (now: number) => {
      const dt = Math.min((now - lastFrame) / 1000, 1 / 30) / SUBSTEPS;
      lastFrame = now;
      for (let substep = 0; substep < SUBSTEPS; substep += 1) {
        if (!pointerInside) {
          idleTime += dt;
          peak.target = 0.5 - 0.56 * Math.cos(idleTime * 2 * Math.PI / SWEEP_DURATION);
        }
        advance(peak, dt);
        for (const { weight } of letters) advance(weight, dt);
      }

      // Weight changes can affect glyph widths. Read geometry before writing styles.
      const width = element.offsetWidth || 1;
      const centers = letters.map(({ letter }) => (letter.offsetLeft + letter.offsetWidth / 2) / width);
      letters.forEach(({ letter, weight }, index) => {
        const distance = (centers[index] - peak.value) / WAVE_SPREAD;
        weight.target = LIGHT_WEIGHT + (BOLD_WEIGHT - LIGHT_WEIGHT) * Math.exp(-(distance ** 2));
        letter.style.fontWeight = clamp(weight.value, 100, 900).toFixed(1);
        const emphasis = clamp((weight.value - LIGHT_WEIGHT) / (BOLD_WEIGHT - LIGHT_WEIGHT), 0, 1);
        letter.style.opacity = (0.42 + 0.58 * emphasis).toFixed(3);
      });
      animation = requestAnimationFrame(animate);
    };

    const stop = () => {
      cancelAnimationFrame(animation);
      for (const { letter } of letters) {
        letter.style.removeProperty("font-weight");
        letter.style.removeProperty("opacity");
      }
    };
    const syncMotion = () => {
      if (reducedMotion.matches) {
        stop();
        resumeSweep();
        return;
      }
      lastFrame = performance.now();
      animation = requestAnimationFrame(animate);
    };

    syncMotion();
    reducedMotion.addEventListener("change", syncMotion);
    element.addEventListener("pointerenter", trackPointer);
    element.addEventListener("pointermove", trackPointer);
    element.addEventListener("pointerleave", resumeSweep);
    element.addEventListener("pointercancel", resumeSweep);
    window.addEventListener("blur", resumeSweep);
    return () => {
      stop();
      reducedMotion.removeEventListener("change", syncMotion);
      element.removeEventListener("pointerenter", trackPointer);
      element.removeEventListener("pointermove", trackPointer);
      element.removeEventListener("pointerleave", resumeSweep);
      element.removeEventListener("pointercancel", resumeSweep);
      window.removeEventListener("blur", resumeSweep);
    };
  }, [text, motionEnabled]);

  return (
    <h1 ref={heading} className="weight-wave" aria-label={text}>
      {Array.from(text, (letter, index) => (
        <span className="weight-wave-letter" key={index} aria-hidden="true">{letter}</span>
      ))}
    </h1>
  );
}
