import { Check, ChevronDown, Palette } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { glassSlide } from "./glassMotion";
import { useMotionPreferences } from "./MotionPreferences";
import { translate, type Language } from "./i18n";

const PRESETS = [
  "#8B5CF6",
  "#6366F1",
  "#3B82F6",
  "#06B6D4",
  "#14B8A6",
  "#22C55E",
  "#84CC16",
  "#EAB308",
  "#F97316",
  "#EF4444",
  "#EC4899",
  "#A855F7",
];

export default function ColorPicker({
  value,
  disabled,
  language,
  onChange,
}: {
  value: string;
  disabled: boolean;
  language: Language;
  onChange: (value: string) => void;
}) {
  const { active } = useMotionPreferences();
  const [position, setPosition] = useState<{
    right: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [hexInput, setHexInput] = useState<string | null>(null);
  const openedColor = useRef(value);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const selection = /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : "#7C3AED";
  const rgb = [1, 3, 5].map((index) =>
    parseInt(selection.slice(index, index + 2), 16),
  );
  const [hue, saturation, brightness] = toHsv(rgb);
  const angle = (hue * Math.PI) / 180;
  const open = Boolean(position && !disabled);
  const t = (key: string) => translate(language, key);
  const hex = (hexInput ?? selection).trim().replace(/^#/, "");
  const validHex = /^[0-9a-f]{6}$/i.test(hex);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !trigger.current?.contains(event.target) &&
        !panel.current?.contains(event.target)
      )
        setPosition(null);
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing && !event.defaultPrevented) {
        event.preventDefault();
        setPosition(null);
        trigger.current?.focus();
      }
    };
    const closeOnResize = () => setPosition(null);
    const scrollParent = trigger.current?.closest(".inspector-scroll");
    scrollParent?.addEventListener("scroll", closeOnResize);
    panel.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"], .wheel-trigger')
      ?.focus({ preventScroll: true });
    window.addEventListener("pointerdown", closeOutside);
    window.addEventListener("keydown", closeWithEscape, true);
    window.addEventListener("resize", closeOnResize);
    return () => {
      window.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("keydown", closeWithEscape, true);
      scrollParent?.removeEventListener("scroll", closeOnResize);
      window.removeEventListener("resize", closeOnResize);
    };
  }, [open]);

  useEffect(() => {
    if (disabled) setPosition(null);
  }, [disabled]);

  const toggle = () => {
    if (position) {
      setPosition(null);
      return;
    }
    const bounds = trigger.current?.getBoundingClientRect();
    if (!bounds) return;
    setExpanded(false);
    setHexInput(null);
    openedColor.current = selection;
    const below = window.innerHeight - bounds.bottom;
    // Use the side of the inspector when the wheel cannot fit above or below.
    if (Math.max(below, bounds.top) < 535) {
      setPosition({
        right: window.innerWidth - bounds.left + 10,
        top: Math.max(8, Math.min(bounds.top - 48, window.innerHeight - 543)),
        maxHeight: window.innerHeight - 16,
      });
      return;
    }
    const above = below < 535;
    setPosition({
      right: Math.max(8, window.innerWidth - bounds.right),
      maxHeight: (above ? bounds.top : below) - 15,
      ...(above
        ? { bottom: window.innerHeight - bounds.top + 7 }
        : { top: bounds.bottom + 7 }),
    });
  };

  const applyColor = () => {
    if (hexInput !== null) onChange(`#${hex.toUpperCase()}`);
    setPosition(null);
    trigger.current?.focus();
  };

  const setColor = (color: string) => {
    setHexInput(null);
    onChange(color);
  };

  const pick = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - bounds.left) / bounds.width - 0.5;
    const dy = (event.clientY - bounds.top) / bounds.height - 0.5;
    const hue = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    const radius = Math.min(1, 2 * Math.hypot(dx, dy));
    setColor(fromHsv(hue, radius, brightness || 1));
  };

  const shell = trigger.current?.closest(".app-shell");
  return (
    <div className="color-picker-wrap">
      <button
        ref={trigger}
        type="button"
        className="color-picker-trigger"
        title={t("选择词条颜色")}
        aria-label={t("选择词条颜色")}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={toggle}
      >
        <i style={{ background: selection }} />
        <span>{selection}</span>
        <Palette size={14} />
        <ChevronDown size={13} />
      </button>
      {shell &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={panel}
                className="color-picker-popover glass-menu"
                role="dialog"
                aria-label={t("选择词条颜色")}
                onBlur={event => {
                  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)
                    && event.relatedTarget !== trigger.current) setPosition(null);
                }}
                style={position!}
                {...(active.menus && glassSlide(4))}
                transition={{ duration: 0.16 }}
              >
                <div className="color-picker-heading">{t("预设色板")}</div>
                <div className="color-swatches">
                  {PRESETS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      title={color}
                      aria-label={`${t("选择")} ${color}`}
                      aria-pressed={color === selection}
                      style={{ "--swatch": color } as React.CSSProperties}
                      onClick={() => setColor(color)}
                    >
                      {color === selection && <Check size={11} />}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="dropdown-trigger wheel-trigger"
                  aria-expanded={expanded}
                  onClick={() => setExpanded((current) => !current)}
                >
                  <span>{t("自定义颜色")}</span>
                  <ChevronDown size={13} />
                </button>
                <AnimatePresence initial={false}>
                  {expanded && (
                    <motion.div
                      className="wheel-panel"
                      initial={active.menus ? { height: 0, opacity: 0 } : false}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: active.menus ? 0.18 : 0 }}
                    >
                      <div className="color-picker-heading">{t("RGB 色轮")}</div>
                      <div
                        className="color-wheel"
                        style={{ "--wheel-brightness": brightness } as React.CSSProperties}
                        role="slider"
                        aria-label={t("色相")}
                        aria-valuemin={0}
                        aria-valuemax={359}
                        aria-valuenow={Math.floor(hue)}
                        tabIndex={0}
                        onPointerDown={(event) => {
                          event.currentTarget.setPointerCapture(event.pointerId);
                          pick(event);
                        }}
                        onPointerMove={(event) => {
                          if (event.buttons & 1) pick(event);
                        }}
                        onKeyDown={(event) => {
                          if (!event.key.startsWith("Arrow")) return;
                          event.preventDefault();
                          const decrease = event.key === "ArrowLeft" || event.key === "ArrowDown";
                          const nextHue = (hue + (decrease ? -5 : 5) + 360) % 360;
                          setColor(fromHsv(nextHue, Math.max(saturation, 0.3), brightness || 1));
                        }}
                      >
                        <span
                          style={{
                            left: 50 + 50 * saturation * Math.sin(angle) + "%",
                            top: 50 - 50 * saturation * Math.cos(angle) + "%",
                            background: selection,
                          }}
                        />
                      </div>
                      <label className="wheel-brightness">
                        {t("亮度")}
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(brightness * 100)}
                          onChange={(event) => setColor(fromHsv(hue, saturation, Number(event.target.value) / 100))}
                        />
                      </label>
                      <div className="rgb-channels">
                        {["红", "绿", "蓝"].map((channel, index) => (
                          <label key={channel}>
                            {t(channel)}
                            <input
                              type="number"
                              min={0}
                              max={255}
                              value={rgb[index]}
                              onChange={(event) => {
                                const channels = [...rgb];
                                channels[index] = Math.min(255, Math.max(0, Number(event.target.value)));
                                setColor(toHex(channels));
                              }}
                            />
                          </label>
                        ))}
                      </div>
                      <div className="rgb-channels color-hex">
                        <label>
                          {t("十六进制")}
                          <input value={hexInput ?? selection}
                            onChange={(event) => setHexInput(event.target.value)}
                          onKeyDown={event => {
                            if (event.key === "Enter" && validHex && !event.nativeEvent.isComposing) {
                              event.preventDefault();
                              applyColor();
                            }
                          }}
                            aria-invalid={!validHex}
                            title={t("请输入六位十六进制颜色值")}
                            spellCheck={false} />
                        </label>
                      </div>
                      <div className="color-picker-actions">
                        <button type="button" className="secondary-button" onClick={() => setColor(openedColor.current)}>{t("重置")}</button>
                        <button type="button" className="primary-button" disabled={!validHex}
                          onClick={applyColor}>{t("确认")}</button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>,
          shell,
        )}
    </div>
  );
}

function toHex(rgb: number[]) {
  return (
    "#" +
    rgb
      .map((channel) => Math.round(channel).toString(16).padStart(2, "0"))
      .join("")
  );
}

function toHsv(rgb: number[]): [number, number, number] {
  const [red, green, blue] = rgb.map((channel) => channel / 255);
  const high = Math.max(red, green, blue);
  const low = Math.min(red, green, blue);
  const span = high - low;
  if (!span) return [0, 0, high];
  const sector =
    high === red
      ? (green - blue) / span
      : high === green
        ? 2 + (blue - red) / span
        : 4 + (red - green) / span;
  return [(sector * 60 + 360) % 360, span / high, high];
}

function fromHsv(hue: number, saturation: number, brightness: number) {
  return toHex(
    [5, 3, 1].map((offset) => {
      const sector = (offset + hue / 60) % 6;
      return (
        255 *
        brightness *
        (1 - saturation * Math.max(0, Math.min(sector, 4 - sector, 1)))
      );
    }),
  );
}
