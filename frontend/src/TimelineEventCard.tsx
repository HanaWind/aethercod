import { memo, useEffect, useRef, type CSSProperties, type MouseEvent } from "react";
import type { TimelineEntry } from "./api";
import { translate, type Language } from "./i18n";
import type { TimelineMode } from "./timelinePreferences";
import { formatWorldDate } from "./worldDate";

export default memo(function TimelineEventCard({
  event, mode, era, language, color, motionEnabled, onDetails, onEntry, onContextMenu,
}: {
  event: TimelineEntry;
  mode: Exclude<TimelineMode, "list">;
  era: string;
  language: Language;
  color: string;
  motionEnabled: boolean;
  onDetails: (event: TimelineEntry) => void;
  onEntry: (id: string) => void;
  onContextMenu: (pointer: MouseEvent<HTMLElement>, event: TimelineEntry) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const date = formatWorldDate(event, era, language);
  const title = event.label || event.date_kind;

  useEffect(() => () => cancelAnimationFrame(frame.current), [motionEnabled]);

  const tilt = ({ currentTarget, clientX, clientY }: MouseEvent<HTMLElement>) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (!surface.current) return;
      const bounds = currentTarget.getBoundingClientRect();
      const x = (clientX - bounds.left) / bounds.width;
      const y = (clientY - bounds.top) / bounds.height;
      const style = surface.current.style;
      style.setProperty("--timeline-tilt-x", (0.5 - y) * 6 + "deg");
      style.setProperty("--timeline-tilt-y", (x - 0.5) * 6 + "deg");
      style.setProperty("--timeline-glare-x", x * 100 + "%");
      style.setProperty("--timeline-glare-y", y * 100 + "%");
    });
  };

  const resetTilt = () => {
    cancelAnimationFrame(frame.current);
    surface.current?.style.removeProperty("--timeline-tilt-x");
    surface.current?.style.removeProperty("--timeline-tilt-y");
  };

  const contents = (
    <>
      <button type="button" className="timeline-card-details" aria-label={title + " · " + date} onClick={() => onDetails(event)} />
      <span className="timeline-card-date">{date}</span>
      <div className="timeline-card-copy">
        <strong>{title}</strong>
        {event.description?.trim() && <p>{event.description}</p>}
      </div>
      <footer className="timeline-card-entries">
        <button type="button" className="timeline-entry-chip"
          title={translate(language, "打开关联词条") + " · " + event.name}
          onClick={(pointer) => {
            pointer.stopPropagation();
            onEntry(event.entity_id);
          }}>
          <span aria-hidden="true" />{event.name}
        </button>
      </footer>
    </>
  );

  return (
    <article
      className="timeline-event-card"
      style={{ "--timeline-color": color } as CSSProperties}
      onContextMenu={(pointer) => onContextMenu(pointer, event)}
      onMouseMove={motionEnabled ? tilt : undefined}
      onMouseLeave={resetTilt}
    >
      <div ref={surface} className={"timeline-card timeline-card-" + mode}>
        <span className="timeline-card-glare" aria-hidden="true" />
        {contents}
      </div>
    </article>
  );
});
