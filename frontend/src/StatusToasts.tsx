import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { Check, CircleAlert } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import type { Entity } from "./api";
import { translate, type Language } from "./i18n";

type StatusNotice = { id: number; message: string; kind: "success" | "error"; expiresAt: number };
export type StatusNotifier = (message: string, kind: StatusNotice["kind"]) => void;
const noticeLifetime = 3000;
const maxNotices = 3;

export function draftIssue(entity: Entity) {
  if (!entity.name.trim()) return "词条名称不能为空";
  const missingField = entity.fields?.some(({ required, name }) =>
    required && (entity.custom_fields[name] == null || entity.custom_fields[name] === ""));
  return missingField ? "请填写必填属性后保存词条" : "";
}

function Toast({ notice, covered, language, motionEnabled }: {
  notice: StatusNotice;
  covered: boolean;
  language: Language;
  motionEnabled: boolean;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(38);
  const present = useIsPresent();
  // Measure the full card independently of the animated slot. Wrapping, font
  // loads and language changes can all alter the amount of each card exposed.
  useLayoutEffect(() => {
    const element = card.current!;
    setHeight(element.offsetHeight);
    const observer = new ResizeObserver(([entry]) => setHeight(entry.borderBoxSize[0].blockSize));
    observer.observe(element, { box: "border-box" });
    return () => observer.disconnect();
  }, []);

  const { kind, message } = notice;
  return (
    <motion.div className="status-toast-slot" data-covered={covered} aria-hidden={!present}
      initial={motionEnabled ? { opacity: 0, height: 0, y: 10 } : false}
      animate={{ opacity: 1, height: covered ? height / 6 : height, y: 0 }}
      exit={{ opacity: 0, height: 0, y: -12 }}
      transition={{ duration: motionEnabled ? .2 : 0, ease: [.22, 1, .36, 1] }}>
      <div ref={card} className={`status-toast glass-menu ${kind}`} role={kind === "error" ? "alert" : "status"}>
        {kind === "success" ? <Check aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
        <span>{translate(language, message)}</span>
      </div>
    </motion.div>
  );
}

export default function StatusToasts({ ref, issue, language, motionEnabled }: {
  ref: Ref<StatusNotifier>;
  issue: string;
  language: Language;
  motionEnabled: boolean;
}) {
  const [queue, setQueue] = useState<StatusNotice[]>([]);
  const sequence = useRef(0);
  const notify = useCallback<StatusNotifier>((message, kind) => {
    const now = performance.now();
    const notice = { id: ++sequence.current, message, kind, expiresAt: now + noticeLifetime };
    setQueue(current => {
      const latest = current.at(-1);
      if (kind === "error" && message === issue && latest?.message === issue && latest.expiresAt > now) return current;
      return [...current, notice].slice(-maxNotices);
    });
  }, [issue]);
  useImperativeHandle(ref, () => notify, [notify]);
  // Report a new issue once. Only an explicit save repeats it after expiry.
  useEffect(() => {
    if (issue) notify(issue, "error");
  }, [issue, notify]);

  // New notices don't restart previous lifetimes. Only the next expiry needs a timer.
  const nextExpiry = Math.min(...queue.map(item => item.expiresAt));
  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => {
      const now = Math.max(nextExpiry, performance.now());
      setQueue(current => current.filter(item => item.expiresAt > now));
    }, Math.max(0, nextExpiry - performance.now()));
    return () => window.clearTimeout(timer);
  }, [nextExpiry]);

  const messages = queue.map((notice, index) => (
    <Toast key={notice.id} notice={notice} covered={index < queue.length - 1}
      language={language} motionEnabled={motionEnabled} />
  ));
  return (
    <div className="status-toast-stack">
      {motionEnabled ? <AnimatePresence initial={false}>{messages}</AnimatePresence> : messages}
    </div>
  );
}
