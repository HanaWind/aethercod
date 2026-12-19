import CommandButton from "./CommandButton";
import { useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import type { EntitySummary, EntityType } from "./api";
import { displayTypeName, translate, type Language } from "./i18n";

const batchSize = 32;

type Props = {
  entries: EntitySummary[];
  types: ReadonlyMap<string, EntityType>;
  language: Language;
  open: boolean;
  collapsed: boolean;
  motionEnabled: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (item: EntitySummary) => void;
  TypeIcon: ComponentType<{ type: EntityType; size: number }>;
};

export default function EntrySearch({
  entries, types, language, open, collapsed, motionEnabled, onOpenChange, onSelect, TypeIcon,
}: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(batchSize);
  const [index, setIndex] = useState(0);
  const [noMatch, setNoMatch] = useState(false);
  const matches = useMemo(() => {
    if (!open) return [];
    const text = query.trim().toLocaleLowerCase();
    return text ? entries.filter(item =>
      `${item.name} ${item.summary}`.toLocaleLowerCase().includes(text)) : entries;
  }, [entries, open, query]);
  const active = Math.min(index, matches.length - 1);
  const label = translate(language, "搜索词条");
  const keyboard = useRef(true);

  useLayoutEffect(() => {
    if (!open) {
      keyboard.current = true;
      setQuery("");
      setLimit(batchSize);
      setIndex(0);
      setNoMatch(false);
    } else if (keyboard.current && active >= 0)
      list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open, query]);

  function select(item: EntitySummary) {
    onSelect(item);
    onOpenChange(false);
  }

  function navigate(step: number) {
    keyboard.current = true;
    const next = Math.max(0, Math.min(matches.length - 1, active + step));
    if (next >= limit) setLimit(limit + batchSize);
    setIndex(next);
  }

  return (
    <CommandButton variant={collapsed ? "rail" : "sidebar"} open={open} active={open}
      label={label} shortLabel={translate(language, "搜索")} placeholder={label} closeLabel={translate(language, "关闭")}
      query={query} motionEnabled={motionEnabled} onOpenChange={onOpenChange}
      activeOption={active < 0 ? undefined : `entry-result-${active}`} onNavigate={navigate}
      onSubmit={() => active < 0 ? setNoMatch(true) : select(matches[active])}
      onQueryChange={value => {
        keyboard.current = true;
        setQuery(value);
        setLimit(batchSize);
        setIndex(0);
        setNoMatch(false);
        if (list.current) list.current.scrollTop = 0;
      }}>
      <div className="palette-label">
        {language === "en" && matches.length !== 1 ? "Entries" : translate(language, "词条")} <span aria-live="polite">{matches.length}</span>
      </div>
      <div ref={list} className="palette-results" role="listbox" id="entry-results" aria-label={label}
        onScroll={({ currentTarget: el }) => {
          if (limit < matches.length && el.scrollHeight - el.scrollTop - el.clientHeight < 100)
            setLimit(limit + batchSize);
        }}>
        {matches.slice(0, limit).map((entry, i) => {
          const type = types.get(entry.type_id);
          const name = type ? displayTypeName(language, type) : "";
          return (
            <button key={entry.id} role="option" tabIndex={-1} id={`entry-result-${i}`}
              aria-selected={active === i} aria-setsize={matches.length} aria-posinset={i + 1}
              className={`palette-result ${active === i ? "highlighted" : ""}`}
              onPointerMove={() => { keyboard.current = false; setIndex(i); }}
              onMouseDown={event => event.preventDefault()} onClick={() => select(entry)}>
              <span className="palette-type-icon" style={{ "--entry-color": entry.color } as React.CSSProperties}>
                {type && <TypeIcon type={type} size={16} />}
              </span>
              <span className="palette-result-copy">
                <strong>{entry.name}</strong>
                {entry.summary && <small>{entry.summary}</small>}
              </span>
              <span className="result-category">{name}</span>
            </button>
          );
        })}
      </div>
      {!matches.length && (
        <div className={`palette-empty ${noMatch ? "palette-no-match" : ""}`} role="status">
          {translate(language, noMatch ? "未找到匹配内容" : "没有匹配的词条")}
        </div>
      )}
      <div className="palette-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd>{translate(language, "选择")}</span>
        <span><kbd>↵</kbd>{translate(language, "打开")}</span>
        <span><kbd>ESC</kbd>{translate(language, "关闭")}</span>
      </div>
    </CommandButton>
  );
}
