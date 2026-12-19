import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import type { Entity } from "./api";
import { translate, type Language } from "./i18n";

export type StatusNotice = { message: string; kind: "success" | "error" };
const noticeLifetime = 3000;

export function draftIssue(entity: Entity) {
  if (!entity.name.trim()) return "词条名称不能为空";
  const missingField = entity.fields?.some(({ required, name }) =>
    required && (entity.custom_fields[name] == null || entity.custom_fields[name] === ""));
  return missingField ? "请填写必填属性后保存词条" : "";
}

export default function StatusToasts({ notice, issue, language, motionEnabled }: {
  notice: StatusNotice | null;
  issue: string;
  language: Language;
  motionEnabled: boolean;
}) {
  // A save result must never replace an unresolved validation warning.
  const [warning, setWarning] = useState(issue);
  useEffect(() => {
    if (issue) {
      setWarning(issue);
      return;
    }
    if (!warning) return;
    const timer = window.setTimeout(() => setWarning(""), noticeLifetime);
    return () => window.clearTimeout(timer);
  }, [issue, warning]);

  const [visible, setVisible] = useState<StatusNotice | null>(null);
  useEffect(() => {
    setVisible(notice);
    if (!notice) return;
    const timer = window.setTimeout(() => setVisible(null), noticeLifetime);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const messages = [
    { id: "warning", message: warning, kind: "error" },
    { id: "status", message: visible?.message, kind: visible?.kind },
  ];
  return (
    <div className="status-toast-stack">
      <AnimatePresence>
        {messages.map(({ id, message, kind }) => message && (
          <motion.div key={id} className={`status-toast glass-menu ${kind}`}
            role={kind === "error" ? "alert" : "status"}
            initial={motionEnabled ? { opacity: 0, y: 8 } : false}
            animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: motionEnabled ? .2 : 0 }}>
            {kind === "success" ? <Check aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
            <span>{translate(language, message)}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
