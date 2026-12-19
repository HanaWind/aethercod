import SidebarToggle from "./SidebarToggle";
import { formatWorldDate } from "./worldDate";
import { Glass } from "glisse";
import Dropdown from "./Dropdown";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronRight, ExternalLink, Filter, Network, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { EntitySummary, EntityType, TimelineEntry } from "./api";
import ElasticScroll from "./ElasticScroll";
import { glassFade, glassSlide, menuReveal, viewFadeTransition } from "./glassMotion";
import ViewFade, { sectionFade } from "./ViewFade";
import { useModal } from "./useModal";
import { displayTypeName, translate, type Language } from "./i18n";
import { TimelineModeControl } from "./TimelineModeControl";
import TimelineEventCard from "./TimelineEventCard";
import TimelineChronicleSpine from "./TimelineChronicleSpine";
import { parseTimelineYear, readTimelineEras, type TimelineMode } from "./timelinePreferences";
import TimelineScatter, { constrainTimelineViewport, constrainTimelineWindow, getTimelineDomain, type YearWindow } from "./TimelineScatter";

const gapThreshold = 20;

export default function TimelineView({
  events,
  types,
  entities,
  era,
  projectPath,
  language,
  mode,
  onModeChange,
  motionEnabled,
  sidebarOpen,
  onToggleSidebar,
  onSelect,
  onRelatedGraph,
}: {
  events: TimelineEntry[];
  types: EntityType[];
  entities: EntitySummary[];
  era: string;
  projectPath: string;
  language: Language;
  mode: TimelineMode;
  onModeChange: (mode: TimelineMode) => void;
  motionEnabled: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onSelect: (entityId: string) => void;
  onRelatedGraph: (entityId: string) => void;
}) {
  const [typeId, setTypeId] = useState("");
  const page = useRef<HTMLDivElement>(null);
  const startInput = useRef<HTMLInputElement>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [scatter, setScatter] = useState<{ selection: YearWindow | null; viewport: YearWindow | null }>({
    selection: null,
    viewport: null,
  });
  const [selectedEvent, setSelectedEvent] = useState<TimelineEntry | null>(null);
  const eventModal = useModal<HTMLElement>(!!selectedEvent, () => setSelectedEvent(null));
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; event: TimelineEntry } | null>(null);
  const startYear = parseTimelineYear(start);
  const endYear = parseTimelineYear(end);
  const invalidStart = Number.isNaN(startYear);
  const invalidEnd = Number.isNaN(endYear);
  const reversed = startYear !== null && endYear !== null && startYear > endYear;
  const yearFilterError = invalidStart || invalidEnd
    ? "请输入有效的整数年份。"
    : reversed ? "起始年份不能晚于终止年份。" : "";
  const hasYearFilter = startYear !== null || endYear !== null;
  const filtered = useMemo(() => events.filter((event) =>
    (!typeId || event.type_id === typeId) &&
    (!hasYearFilter || (event.year !== null && !yearFilterError &&
      (startYear === null || event.year >= startYear) &&
      (endYear === null || event.year <= endYear))),
  ), [endYear, events, hasYearFilter, startYear, typeId, yearFilterError]);
  const names = useMemo(() => new Map(types.map((type) => [type.id, displayTypeName(language, type)])), [language, types]);
  const scatterTypes = useMemo(() => types.filter((type) => !type.hidden && (!typeId || type.id === typeId)).map(({ id }) => id),
    [typeId, types]);
  const colors = useMemo(() => new Map(entities.map(({ id, color }) => [id, color])), [entities]);
  const eras = useMemo(() => readTimelineEras(projectPath), [projectPath]);
  const domain = useMemo(() => getTimelineDomain(filtered), [filtered]);
  const viewport = useMemo(() => domain && constrainTimelineViewport(scatter.viewport, domain), [domain, scatter.viewport]);
  const selection = useMemo(() => constrainTimelineWindow(scatter.selection, viewport), [scatter.selection, viewport]);
  const zoomed = viewport !== null && domain !== null && (viewport.start !== domain.start || viewport.end !== domain.end);
  const visibleRange = selection ?? (zoomed ? viewport : null);
  const firstVisible = visibleRange?.start;
  const lastVisible = visibleRange?.end;
  const displayed = useMemo(() => mode === "scatter" && firstVisible !== undefined && lastVisible !== undefined
    ? filtered.filter(({ year }) => year !== null && year >= firstVisible && year <= lastVisible)
    : filtered, [filtered, mode, firstVisible, lastVisible]);
  const changeScatterSelection = useCallback((selection: YearWindow, viewport: YearWindow) => {
    setScatter((current) => current.selection?.start === selection.start && current.selection.end === selection.end
      && current.viewport?.start === viewport.start && current.viewport.end === viewport.end
      ? current : { selection, viewport });
  }, []);
  const changeScatterZoom = useCallback((next: YearWindow | null) => {
    setScatter((current) => ({
      viewport: next,
      selection: constrainTimelineWindow(current.selection, next),
    }));
  }, []);
  const t = (value: string) => translate(language, value);
  const animation = motionEnabled ? viewFadeTransition : { duration: 0 };
  const modalHost = page.current?.closest(".app-shell");
  const clearYears = () => {
    setStart("");
    setEnd("");
    startInput.current?.focus();
  };
  const openContextMenu = useCallback((pointer: React.MouseEvent<HTMLElement>, event: TimelineEntry) => {
    pointer.preventDefault();
    const bounds = pointer.currentTarget.getBoundingClientRect();
    const keyboard = pointer.button === 0 && pointer.detail === 0;
    setContextMenu({
      x: Math.max(8, Math.min(keyboard ? bounds.left : pointer.clientX, window.innerWidth - 210)),
      y: Math.max(8, Math.min(keyboard ? bounds.bottom : pointer.clientY, window.innerHeight - 92)),
      event,
    });
  }, []);

  const empty = !displayed.length && !yearFilterError && (
    <div className="empty-view timeline-empty">
      <CalendarDays size={22} />
      <strong>{t(events.length ? "没有符合筛选条件的事件" : "时间线尚无纪年节点")}</strong>
      {events.length > 0 && (hasYearFilter || typeId || visibleRange) && (
        <button type="button" className="secondary-button" onClick={() => {
          clearYears();
          setTypeId("");
          setScatter({ selection: null, viewport: null });
        }}>
          <RotateCcw size={14} aria-hidden="true" />
          {t("重置")}
        </button>
      )}
    </div>
  );

  useEffect(() => {
    if (!contextMenu) return;
    const dismiss = () => setContextMenu(null);
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("blur", dismiss);
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", dismissOnEscape);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("keydown", dismissOnEscape);
    };
  }, [contextMenu]);

  return (
    <div className="timeline-page" ref={page}>
      <header className="timeline-view-header">
        <Glass className="optical-surface optical-toolbar" aria-hidden="true" />
        <div className="timeline-heading">
          <SidebarToggle language={language} open={sidebarOpen} onToggle={onToggleSidebar} />
          <h1>{t("时间线")}</h1>
          {era.trim() && <span className="timeline-era-chip liquid-glass" title={era}>{era}</span>}
        </div>
        <div className="timeline-header-actions">
          <div className="timeline-year-filters" role="group" aria-label={t("年份筛选")}
            data-invalid={Boolean(yearFilterError)} data-active={hasYearFilter}>
            <Glass className="optical-surface optical-toolbar" aria-hidden="true" />
            <input
              ref={startInput}
              value={start}
              placeholder={t("起始年份")}
              aria-label={t("起始年份")}
              onChange={(event) => setStart(event.target.value)}
              aria-invalid={invalidStart || reversed}
              aria-describedby={yearFilterError ? "timeline-year-error" : undefined}
            />
            <span className="timeline-year-separator" aria-hidden="true">—</span>
            <input
              value={end}
              placeholder={t("终止年份")}
              aria-label={t("终止年份")}
              onChange={(event) => setEnd(event.target.value)}
              aria-invalid={invalidEnd || reversed}
              aria-describedby={yearFilterError ? "timeline-year-error" : undefined}
            />
            <button type="button" className="icon-button timeline-year-clear" title={t("清空年份筛选")}
              aria-label={t("清空年份筛选")} disabled={!start && !end}
              onClick={clearYears}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="view-filter timeline-type-filter liquid-glass" data-active={!!typeId}>
            <Filter size={14} aria-hidden="true" />
            <Dropdown
              label={language === "en" ? "Filter timeline by type" : "筛选时间线类型"}
              revealMotion={motionEnabled}
              value={typeId}
              onChange={setTypeId}
              options={[{ value: "", label: t("全部类型") }, ...types.map((type) => ({
                value: type.id, label: displayTypeName(language, type),
              }))]}
            />
          </div>
          <TimelineModeControl mode={mode} onChange={onModeChange} language={language} label={t("时间线展示方案")} />
        </div>
      </header>
      {yearFilterError && <div id="timeline-year-error" role="status">{t(yearFilterError)}</div>}
      <AnimatePresence initial={false} mode="wait">
      <ViewFade className="timeline-view-panel" key={mode} motionEnabled={motionEnabled}
        animation={sectionFade}>
        {mode === "scatter" && domain && viewport && (
          <TimelineScatter events={filtered} names={names} colors={colors} era={era} language={language}
            typeIds={scatterTypes} domain={domain} viewport={viewport} selection={selection} motionEnabled={motionEnabled}
            onZoom={changeScatterZoom}
            onChange={changeScatterSelection}
            onEvent={setSelectedEvent} />
        )}
        {empty || <ElasticScroll className={"timeline-page-scroll timeline-scroll-" + mode}>
          <div className={mode === "list" ? "timeline-track" : "timeline-track-" + mode}>
            {mode === "axis" && <TimelineChronicleSpine events={displayed} colors={colors} />}
            <AnimatePresence initial={false} mode={mode === "scatter" ? "popLayout" : "sync"}>
              {displayed.map((event, index) => {
                const previous = displayed[index - 1]?.year;
                const year = event.year;
                const gap = mode === "axis" && previous != null && year !== null ? Math.max(0, year - previous) : 0;
                const boundaries = mode === "axis" && year !== null ? eras.filter((boundary) => boundary.year <= year) : [];
                const shownBoundaries = previous == null ? boundaries.slice(-1) : boundaries.filter((boundary) => boundary.year > previous);
                if (mode === "axis" && previous != null && previous < 0 && year !== null &&
                    year >= 0 && !shownBoundaries.some((boundary) => boundary.year === 0)) {
                  shownBoundaries.push({ year: 0, name: era || t("纪年起点") });
                  shownBoundaries.sort((left, right) => left.year - right.year);
                }

                const color = colors.get(event.entity_id) ?? "var(--accent)";
                const dateLabel = mode === "list" ? formatWorldDate(event, era, language) : "";
                const card = mode === "list" ? (
                  <button type="button" className="timeline-card-list"
                    aria-label={`${event.label || event.date_kind} · ${dateLabel} · ${event.name}`}
                    onClick={() => onSelect(event.entity_id)}
                    onContextMenu={(pointer) => openContextMenu(pointer, event)}>
                    <span className="timeline-list-copy">
                      <strong>{event.label || event.date_kind}</strong>
                      {event.description?.trim() && <span>{event.description}</span>}
                    </span>
                    <span className="timeline-entry-chip timeline-list-entity" title={event.name}>
                      <span aria-hidden="true" />
                      {event.name} · {names.get(event.type_id) ?? t("词条")}
                      <ChevronRight className="timeline-entry-arrow" size={13} aria-hidden="true" />
                    </span>
                  </button>
                ) : (
                  <TimelineEventCard event={event} mode={mode} era={era} language={language}
                    color={color} motionEnabled={motionEnabled}
                    onDetails={setSelectedEvent} onEntry={onSelect}
                    onContextMenu={openContextMenu} />
                );

                return (
                  <motion.div
                    className={mode === "list" ? "timeline-motion-row" : "timeline-row-" + mode}
                    style={mode === "list" ? { "--timeline-color": color } as CSSProperties : undefined}
                    data-side={mode === "axis" ? (index % 2 ? "right" : "left") : undefined}
                    key={event.id}
                    layout={motionEnabled ? "position" : false}
                    initial={motionEnabled && mode !== "scatter" ? { height: 0 } : false}
                    animate={mode === "scatter" ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                    exit={mode === "scatter" ? { opacity: 0, pointerEvents: "none" } : { height: 0, opacity: 0, pointerEvents: "none" }}
                    transition={animation}
                  >
                    {mode === "list" && (
                      <>
                        <span className="timeline-list-date">{dateLabel}</span>
                        <span className="timeline-card-node" aria-hidden="true" />
                      </>
                    )}
                    {mode === "axis" && (
                      <>
                        <div className="timeline-axis-gap" style={{ height: Math.min(176, gap * 0.9) + (gap >= gapThreshold ? 28 : 0) }}>
                          {gap >= gapThreshold && (
                            <span className="timeline-gap-badge" title={era}>
                              {t("+{count} 年").replace("{count}", () => gap.toLocaleString(language))}
                            </span>
                          )}
                        </div>
                        {shownBoundaries.map((boundary) => (
                          <div className="timeline-era-divider" key={boundary.year}>
                            <div className="timeline-era-banner">
                              <span>{boundary.year}</span>{boundary.name}
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                    {mode === "axis" ? (
                      <div className="timeline-axis-event" style={{ "--timeline-color": color } as CSSProperties}>
                        <div className="timeline-axis-mark" data-event-id={event.id} aria-hidden="true">
                          <span />
                        </div>
                        {card}
                      </div>
                    ) : card}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </ElasticScroll>}
      </ViewFade>
      </AnimatePresence>
      {modalHost && createPortal(<>
        <AnimatePresence>
          {contextMenu && (
            <motion.div
              className="context-menu glass-menu"
              role="menu"
              style={{ left: contextMenu.x, top: contextMenu.y }}
              {...menuReveal(motionEnabled)}
              onPointerDown={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
            >
              {mode === "list" && (
                <button role="menuitem" autoFocus onClick={() => {
                  setSelectedEvent(contextMenu.event);
                  setContextMenu(null);
                }}>
                  <CalendarDays size={14} />
                  {t("事件详情")}
                </button>
              )}
              <button
                role="menuitem"
                autoFocus={mode !== "list"}
                onClick={() => {
                  const entityId = contextMenu.event.entity_id;
                  setContextMenu(null);
                  onRelatedGraph(entityId);
                }}
              >
                <Network size={14} />
                {t("关联图谱")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {selectedEvent && (
            <motion.div className="modal-scrim timeline-event-scrim"
              {...glassFade} transition={animation} onMouseDown={() => setSelectedEvent(null)}>
              <motion.section {...eventModal} className="timeline-event-dialog"
                aria-labelledby="timeline-event-title"
                {...glassSlide(6)} transition={animation}
                onMouseDown={(event) => event.stopPropagation()}>
                <Glass className="timeline-event-glass optical-overlay" aria-hidden="true" />
                <div className="timeline-event-content">
                  <header>
                    <div>
                      <span className="section-kicker">{t("事件详情")}</span>
                      <h2 id="timeline-event-title" title={selectedEvent.label || selectedEvent.date_kind}>
                        {selectedEvent.label || selectedEvent.date_kind}
                      </h2>
                    </div>
                    <button className="icon-button" data-initial-focus title={t("关闭")} aria-label={t("事件详情关闭")}
                      onClick={() => setSelectedEvent(null)}>
                      <X size={16} />
                    </button>
                  </header>
                  <div className="timeline-event-body" tabIndex={0}>
                    <div className="timeline-event-meta">
                      <span><CalendarDays size={14} />{formatWorldDate(selectedEvent, era, language)}</span>
                      <span><i style={{ background: colors.get(selectedEvent.entity_id) ?? "var(--accent)" }} />
                        {selectedEvent.name} · {names.get(selectedEvent.type_id) ?? t("词条")}
                      </span>
                    </div>
                    <p className="timeline-event-description">
                      {selectedEvent.description?.trim() || t("暂无事件说明")}
                    </p>
                  </div>
                  <footer>
                    <button className="primary-button" onClick={() => {
                      setSelectedEvent(null);
                      onSelect(selectedEvent.entity_id);
                    }}>
                      <ExternalLink size={14} />
                      {t("打开关联词条")}
                    </button>
                  </footer>
                </div>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>
      </>, modalHost)}
    </div>
  );
}
