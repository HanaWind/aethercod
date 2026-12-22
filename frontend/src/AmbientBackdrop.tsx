import { useLayoutEffect, useRef, useState } from "react";
import StardustCanvas from "./StardustCanvas";

type Theme = "light" | "dark";
type Orbit = { width: number; height: number; x: number; y: number };

const palettes = {
  dark: {
    base: "#0B1026",
    glows: [{ color: "124 92 255", alpha: 17 }, { color: "34 211 238", alpha: 13 }],
    orbit: ["rgb(124 191 255 / 72%)", "rgb(177 150 255 / 58%)"],
  },
  light: {
    base: "#EEF1F8",
    glows: [{ color: "99 102 241", alpha: 9 }, { color: "129 140 248", alpha: 5 }],
    orbit: ["rgb(68 117 205 / 57%)", "rgb(126 99 202 / 47%)"],
  },
};
const glowPositions = [[.21, .25, .68], [.79, .54, .55]] as const;

function WelcomeOptics({ theme, lens, onTexture }: {
  theme: Theme;
  lens: HTMLElement;
  onTexture: (image: HTMLImageElement | null) => void;
}) {
  const artwork = useRef<SVGSVGElement>(null);
  const [orbit, setOrbit] = useState<Orbit | null>(null);

  useLayoutEffect(() => {
    const surface = artwork.current;
    if (!surface) return;

    const measure = () => {
      const bounds = surface.getBoundingClientRect();
      if (!bounds.width || !bounds.height || !lens.isConnected) return;
      const mark = lens.getBoundingClientRect();
      const next = {
        width: bounds.width,
        height: bounds.height,
        x: mark.left + mark.width / 2 - bounds.left,
        y: mark.top + mark.height / 2 - bounds.top,
      };
      setOrbit((current) => current && current.width === next.width && current.height === next.height
        && current.x === next.x && current.y === next.y ? current : next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(surface);
    observer.observe(lens);
    const welcome = lens.closest(".startup-welcome");
    if (welcome) observer.observe(welcome);
    return () => observer.disconnect();
  }, [lens]);

  useLayoutEffect(() => {
    const surface = artwork.current;
    if (!orbit || !surface) return;
    const source = new Image();
    const svg = new XMLSerializer().serializeToString(surface);
    source.onload = () => onTexture(source);
    source.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return () => { source.onload = null; };
  }, [orbit, theme, onTexture]);

  useLayoutEffect(() => () => onTexture(null), [onTexture]);

  const palette = palettes[theme];
  const span = orbit ? Math.min(orbit.width * .65, 760) : 0;

  return (
    <>
      <svg ref={artwork} className="ambient-orbit" width={orbit?.width} height={orbit?.height}
        viewBox={orbit ? `0 0 ${orbit.width} ${orbit.height}` : undefined}>
        {orbit && (
          <>
            <defs>
              {glowPositions.map(([x, y, radius], index) => {
                const { color, alpha } = palette.glows[index];
                return (
                  <radialGradient key={index} id={`ambient-glow-${index}`} cx={x} cy={y} r={radius}>
                    <stop offset={0} stopColor={`rgb(${color})`} stopOpacity={alpha / 100} />
                    <stop offset={1} stopColor={`rgb(${color})`} stopOpacity={0} />
                  </radialGradient>
                );
              })}
              <linearGradient id="ambient-orbit-gradient" gradientUnits="userSpaceOnUse"
                x1={-span} y1={0} x2={span} y2={0}>
                <stop offset={0} stopColor={palette.orbit[0]} stopOpacity={0} />
                <stop offset={.47} stopColor={palette.orbit[0]} />
                <stop offset={.63} stopColor={palette.orbit[1]} />
                <stop offset={1} stopColor={palette.orbit[1]} stopOpacity={0} />
              </linearGradient>
            </defs>
            <rect width="100%" height="100%" fill={palette.base} />
            <rect width="100%" height="100%" fill="url(#ambient-glow-0)" />
            <rect width="100%" height="100%" fill="url(#ambient-glow-1)" />
            <g transform={`translate(${orbit.x} ${orbit.y})`} fill="none"
              stroke="url(#ambient-orbit-gradient)" strokeWidth={1.35}>
              {[-23, 0, 23].map((offset) => (
                <path key={offset} d={`M ${-span} ${106 + offset} C ${-span * .43} ${100 + offset} ${span * .43} ${-100 + offset} ${span} ${-106 + offset}`} />
              ))}
            </g>
          </>
        )}
      </svg>
    </>
  );
}

export default function AmbientBackdrop({ theme, lens, motionEnabled }: {
  theme: Theme;
  lens: HTMLElement | null;
  motionEnabled: boolean;
}) {
  const [texture, setTexture] = useState<HTMLImageElement | null>(null);
  const { base, glows } = palettes[theme];
  const background = glowPositions.map(([x, y, radius], index) => {
    const { color, alpha } = glows[index];
    return `radial-gradient(ellipse ${radius * 100}% ${radius * 100}% at ${x * 100}% ${y * 100}%, rgb(${color} / ${alpha}%), rgb(${color} / 0%))`;
  }).reverse().join(", ");

  return (
    <div className="ambient-backdrop" aria-hidden="true">
      <div className="ambient-base" data-glisse-backdrop={lens ? undefined : ""}
        style={{ backgroundColor: base, backgroundImage: background }} />
      {lens && <WelcomeOptics theme={theme} lens={lens} onTexture={setTexture} />}
      <StardustCanvas theme={theme} motionEnabled={motionEnabled} backdrop={lens ? texture : null} />
    </div>
  );
}
