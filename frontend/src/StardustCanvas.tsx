import { useLayoutEffect, useRef } from "react";

type Theme = "light" | "dark";
type Options = { theme: Theme; motionEnabled: boolean; backdrop: HTMLImageElement | null };

const colors = {
  dark: ["#F8FAFC", "#67E8F9", "#C084FC"],
  light: ["#475569", "#6366F1", "#818CF8"],
};
const layers = [
  { count: 45, radius: [.8, 1.4], opacity: [.25, .5], speed: [.7, 2], parallax: .015, kind: "stars" },
  { count: 32, radius: [1.6, 2.6], opacity: [.45, .75], speed: [1.6, 4.8], parallax: .035, kind: "dust" },
  { count: 13, radius: [5, 11], opacity: [.14, .28], speed: [2.2, 5.6], parallax: .075, kind: "bokeh" },
] as const;
const circle = Math.PI * 2;
const spriteSize = 40;
const paintInterval = 1000 / 60;
const randomIn = ([min, max]: readonly [number, number]) => min + Math.random() * (max - min);
const wrap = (value: number, range: number) => value - Math.floor(value / range) * range;
const normalize = (value: number) => Math.max(-1, Math.min(1, value));

function mountStardust(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const pen = context;
  const sprites = document.createElement("canvas");
  sprites.width = spriteSize * 3;
  sprites.height = spriteSize;
  const spritePen = sprites.getContext("2d");
  if (!spritePen) return;

  const field = layers.map((layer) => ({
    ...layer,
    bufferX: 0,
    bufferY: 0,
    particles: Array.from({ length: layer.count }, (_, index) => {
      const direction = Math.random() * circle;
      const speed = randomIn(layer.speed);
      return {
        x: Math.random(), y: Math.random(),
        vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed,
        phase: Math.random() * circle, frequency: randomIn([.6, 1.4]),
        radius: randomIn(layer.radius), opacity: randomIn(layer.opacity), color: index % 3,
      };
    }),
  }));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let options: Options | undefined;
  let palette = colors.light;
  let width = 0;
  let height = 0;
  let ratio = 0;
  let frame: number | null = null;
  let previous: number | null = null;
  let nextPaint = 0;
  let time = 0;
  let targetX = 0;
  let targetY = 0;
  let cameraX = 0;
  let cameraY = 0;

  function draw() {
    pen.clearRect(0, 0, width, height);
    if (options?.backdrop) pen.drawImage(options.backdrop, 0, 0, width, height);
    for (const layer of field) {
      const offsetX = -cameraX * width * layer.parallax;
      const offsetY = -cameraY * height * layer.parallax;
      const spanX = width + 2 * layer.bufferX;
      const spanY = height + 2 * layer.bufferY;
      for (const p of layer.particles) {
        const x = wrap(p.x * width + p.vx * time + layer.bufferX, spanX) - layer.bufferX + offsetX;
        const y = wrap(p.y * height + p.vy * time + layer.bufferY, spanY) - layer.bufferY + offsetY;
        if (x + p.radius < 0 || x - p.radius > width || y + p.radius < 0 || y - p.radius > height) continue;

        if (layer.kind === "bokeh") {
          const diameter = p.radius * 2;
          pen.globalAlpha = p.opacity;
          pen.drawImage(sprites, p.color * spriteSize, 0, spriteSize, spriteSize,
            x - p.radius, y - p.radius, diameter, diameter);
          continue;
        }

        const [low, high] = layer.opacity;
        pen.globalAlpha = layer.kind === "dust"
          ? low + (high - low) * (.5 + .5 * Math.sin(time * p.frequency + p.phase))
          : p.opacity;
        pen.fillStyle = palette[p.color];
        pen.beginPath();
        pen.arc(x, y, p.radius, 0, circle);
        pen.fill();
      }
    }
    pen.globalAlpha = 1;
  }

  const canAnimate = () => Boolean(options?.motionEnabled) && !reduced.matches;

  function tick(now: number) {
    frame = null;
    if (document.hidden || !canAnimate()) return;
    frame = requestAnimationFrame(tick);
    if (now + .5 < nextPaint) return;
    const elapsed = previous === null ? 0 : Math.min((now - previous) / 1000, .05);
    nextPaint = (now - nextPaint >= paintInterval ? now : nextPaint) + paintInterval;
    previous = now;
    time += elapsed;
    // Keep the 0.06 response at 60 Hz while matching it at other refresh rates.
    const blend = 1 - .94 ** (elapsed * 60);
    cameraX += (targetX - cameraX) * blend;
    cameraY += (targetY - cameraY) * blend;
    draw();
  }

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    previous = null;
    nextPaint = 0;
  }

  function centerPointer() {
    targetX = targetY = 0;
  }

  function refresh() {
    stop();
    if (!options || document.hidden || !width || !height) return;
    if (!canAnimate()) {
      centerPointer();
      cameraX = cameraY = 0;
      draw();
      return;
    }
    frame = requestAnimationFrame(tick);
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    const nextRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    if (bounds.width === width && bounds.height === height && nextRatio === ratio) return;
    width = bounds.width;
    height = bounds.height;
    ratio = nextRatio;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (const layer of field) {
      layer.bufferX = Math.ceil(width * layer.parallax + layer.radius[1] + 2);
      layer.bufferY = Math.ceil(height * layer.parallax + layer.radius[1] + 2);
    }
    refresh();
  }

  function onMouseMove(event: MouseEvent) {
    if (!canAnimate() || document.hidden) return;
    targetX = normalize(2 * event.clientX / window.innerWidth - 1);
    targetY = normalize(2 * event.clientY / window.innerHeight - 1);
  }

  function onVisibilityChange() {
    if (document.hidden) centerPointer();
    refresh();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener("resize", resize);
  window.addEventListener("mousemove", onMouseMove, { passive: true });
  document.documentElement.addEventListener("mouseleave", centerPointer);
  window.addEventListener("blur", centerPointer);
  document.addEventListener("visibilitychange", onVisibilityChange);
  reduced.addEventListener("change", refresh);
  resize();

  return {
    update(next: Options) {
      if (options?.theme !== next.theme) {
        palette = colors[next.theme];
        spritePen.clearRect(0, 0, sprites.width, sprites.height);
        const radius = spriteSize / 2;
        palette.forEach((color, index) => {
          const x = index * spriteSize + radius;
          const glow = spritePen.createRadialGradient(x, radius, 0, x, radius, radius);
          glow.addColorStop(0, color);
          glow.addColorStop(.45, `${color}80`);
          glow.addColorStop(1, `${color}00`);
          spritePen.fillStyle = glow;
          spritePen.fillRect(index * spriteSize, 0, spriteSize, spriteSize);
        });
      }
      options = next;
      refresh();
    },
    dispose() {
      stop();
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      document.documentElement.removeEventListener("mouseleave", centerPointer);
      window.removeEventListener("blur", centerPointer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      reduced.removeEventListener("change", refresh);
    },
  };
}

export default function StardustCanvas({ theme, motionEnabled, backdrop }: Options) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof mountStardust>>(undefined);

  useLayoutEffect(() => {
    if (!canvas.current) return;
    const field = mountStardust(canvas.current);
    renderer.current = field;
    return () => field?.dispose();
  }, []);

  useLayoutEffect(() => {
    renderer.current?.update({ theme, motionEnabled, backdrop });
  }, [theme, motionEnabled, backdrop]);

  return <canvas ref={canvas} className="ambient-stardust" data-glisse-backdrop={backdrop ? "" : undefined} />;
}
