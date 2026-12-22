import { Glass } from "glisse";
import { BookOpen, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Project } from "./api";
import { translate, type Language } from "./i18n";

export type RecentLibrary = Pick<Project, "path" | "name">;
type Preview = { library: RecentLibrary; button: HTMLButtonElement };

// Keep both ends intact even for wide CJK characters and joined emoji.
function fitFilename(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  const chars = Array.from(new Intl.Segmenter().segment(text), part => part.segment);
  const shorten = (count: number) => chars.slice(0, Math.ceil(count / 2)).join("") + "…" +
    chars.slice(chars.length - Math.floor(count / 2)).join("");
  let low = 0, high = chars.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(shorten(mid)).width <= width) low = mid;
    else high = mid - 1;
  }
  return shorten(low);
}

function RecentFilename({ path }: { path: string }) {
  const basename = path.split(/[\\/]/).at(-1) || path;
  const stem = basename.replace(/\.aethercod$/i, "") || basename;
  const label = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState(stem);
  useLayoutEffect(() => {
    const element = label.current;
    const ctx = document.createElement("canvas").getContext("2d");
    if (!element || !ctx) return;
    const fit = () => {
      const style = getComputedStyle(element);
      ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
      setText(fitFilename(ctx, stem, parseFloat(style.width) - 1));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [stem]);
  return <span ref={label}>{text}</span>;
}

export default function RecentLibraries({ libraries, language, onOpen, onRemove }: {
  libraries: RecentLibrary[];
  language: Language;
  onOpen: (path: string) => void;
  onRemove: (path: string) => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const timer = useRef<number | undefined>(undefined);
  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    setPreview(null);
  }, []);
  const show = (library: RecentLibrary, button: HTMLButtonElement) => {
    dismiss();
    timer.current = window.setTimeout(() => setPreview({ library, button }), 400);
  };

  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") dismiss(); };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", dismiss);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [dismiss]);

  const shell = preview?.button.closest(".app-shell");
  useLayoutEffect(() => {
    const tip = tooltip.current;
    if (!preview || !tip) return;
    const anchor = preview.button.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const zoom = tip.currentCSSZoom || 1;
    const gap = 8 * zoom;
    const left = anchor.left + (anchor.width - box.width) / 2;
    const above = anchor.top - box.height - gap;
    const top = above >= gap ? above : anchor.bottom + gap;
    tip.style.left = Math.max(gap, Math.min(left, window.innerWidth - box.width - gap)) / zoom + "px";
    tip.style.top = Math.max(gap, Math.min(top, window.innerHeight - box.height - gap)) / zoom + "px";
  }, [preview]);

  const removeLabel = translate(language, "移除最近打开记录");
  return (
    <section className="startup-recents" aria-labelledby="recent-libraries-title">
      <h2 id="recent-libraries-title">{translate(language, "最近打开")}</h2>
      <ul className="recent-libraries">
        {libraries.map(library => (
          <li className="recent-library" key={library.path}>
            <Glass className="recent-library-glass optical-card" variant="clear">
              <button type="button" className="recent-open" aria-label={library.name}
                aria-description={library.path}
                aria-describedby={preview?.library === library ? tooltipId : undefined}
                onMouseEnter={event => show(library, event.currentTarget)} onMouseLeave={dismiss}
                onFocus={event => { if (event.currentTarget.matches(":focus-visible")) show(library, event.currentTarget); }}
                onBlur={dismiss}
                onClick={() => { dismiss(); onOpen(library.path); }}>
                <span className="recent-badge" aria-hidden="true"><BookOpen size={17} /></span>
                <span className="recent-copy">
                  <strong>{library.name}</strong>
                  <RecentFilename path={library.path} />
                </span>
              </button>
              <button type="button" className="recent-remove" title={removeLabel}
                aria-label={removeLabel + " " + library.name}
                onClick={event => {
                  dismiss();
                  if (event.detail === 0) {
                    const card = event.currentTarget.closest("li");
                    const neighbor = card?.nextElementSibling ?? card?.previousElementSibling;
                    const next = neighbor?.querySelector<HTMLButtonElement>(".recent-open")
                      ?? card?.closest(".startup-welcome")?.querySelector<HTMLButtonElement>(".welcome-actions button");
                    next?.focus();
                  }
                  onRemove(library.path);
                }}>
                <X size={13} aria-hidden="true" />
              </button>
            </Glass>
          </li>
        ))}
      </ul>
      {shell && preview && createPortal(
        <div ref={tooltip} role="tooltip" id={tooltipId} className="recent-tooltip glass-menu">
          <strong aria-hidden="true">{preview.library.name}</strong>
          <span>{preview.library.path}</span>
        </div>, shell,
      )}
    </section>
  );
}
