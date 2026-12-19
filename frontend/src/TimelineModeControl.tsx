import { Columns2, List, Plus, ScatterChart, X } from "lucide-react";
import { Glass } from "glisse";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { translate, type Language } from "./i18n";
import { parseTimelineYear, readTimelineEras, timelineModes, writeTimelineEras, type TimelineMode } from "./timelinePreferences";

const icons = { list: List, axis: Columns2, scatter: ScatterChart };

export function TimelineModeControl({ mode, onChange, language, label }: {
  mode: TimelineMode;
  onChange: (mode: TimelineMode) => void;
  language: Language;
  label: string;
}) {
  const name = useId();
  const control = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = control.current;
    if (!root) return;
    const active = root.querySelector<HTMLInputElement>("input:checked")?.parentElement;
    if (!active) return;
    const measure = () => {
      root.style.setProperty("--timeline-thumb-x", `${active.offsetLeft}px`);
      root.style.setProperty("--timeline-thumb-width", getComputedStyle(active).width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    root.querySelectorAll(".timeline-mode-option").forEach((option) => observer.observe(option));
    return () => observer.disconnect();
  }, [mode, language]);

  return (
    <div ref={control} className="timeline-mode-control" role="radiogroup" aria-label={label} lang={language}>
      <Glass className="optical-surface optical-toolbar" aria-hidden="true" />
      <span className="timeline-mode-thumb" aria-hidden="true" />
      {timelineModes.map(({ value, label: title }) => {
        const Icon = icons[value];
        const text = translate(language, title);
        return (
          <label className="timeline-mode-option" key={value} title={text}>
            <input type="radio" name={name} value={value} aria-label={text}
              checked={mode === value} onChange={() => onChange(value)} />
            <Icon size={14} aria-hidden="true" />
            <span>{text}</span>
          </label>
        );
      })}
    </div>
  );
}

export function TimelineEraPreferences({ path, language }: { path: string; language: Language }) {
  const [eras, setEras] = useState(() => readTimelineEras(path));
  const [year, setYear] = useState("");
  const [name, setName] = useState("");
  const parsed = parseTimelineYear(year);
  const valid = parsed !== null && Number.isSafeInteger(parsed);
  const t = (text: string) => translate(language, text);

  const update = (next: typeof eras) => {
    writeTimelineEras(path, next);
    setEras(next);
  };

  return (
    <div className="timeline-era-preferences">
      <h3>{t("纪元分界")}</h3>
      <div className="timeline-era-inputs">
        <label className="settings-row">
          <span className="settings-label">{t("纪元起始年份")}</span>
          <input className="tabular-nums" value={year} aria-invalid={Boolean(year.trim()) && !valid}
            onChange={(event) => setYear(event.target.value)} />
        </label>
        <label className="settings-row">
          <span className="settings-label">{t("纪元名称")}</span>
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <div className="settings-form-actions">
          <button className="secondary-button" type="button" disabled={!valid || !name.trim()} onClick={() => {
            if (!valid || parsed === null || !name.trim()) return;
            update([...eras.filter((era) => era.year !== parsed), { year: parsed, name: name.trim() }]
              .sort((left, right) => left.year - right.year));
            setYear("");
            setName("");
          }}><Plus size={14} />{t("添加分界")}</button>
        </div>
      </div>
      {eras.length > 0 && (
        <ul className="timeline-era-list">
          {eras.map((era) => (
            <li className="settings-row" key={era.year}>
              <span className="settings-label tabular-nums">{era.year} · {era.name}</span>
              <button className="icon-button compact" type="button"
                title={t("移除分界")} aria-label={`${t("移除分界")} ${era.name}`}
                onClick={() => update(eras.filter(({ year }) => year !== era.year))}>
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
