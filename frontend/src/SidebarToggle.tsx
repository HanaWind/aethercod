import { ChevronRight } from "lucide-react";
import { translate, type Language } from "./i18n";

type Props = {
  language: Language;
  open: boolean;
  onToggle: () => void;
};

export default function SidebarToggle({ language, open, onToggle }: Props) {
  const label = translate(language, open ? "收起侧栏" : "展开侧栏");
  return (
    <button type="button" className="icon-button sidebar-toggle"
      title={label} aria-label={label} aria-expanded={open}
      aria-controls="workspace-sidebar" onClick={onToggle}>
      <ChevronRight size={16} />
    </button>
  );
}
