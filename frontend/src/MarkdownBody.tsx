import type { Parent, RootContent } from "mdast";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import type { Language } from "./i18n";

// Extend plain text only. Code, math, images and existing links keep their
// literal contents, and a library name cannot inject a second Markdown link.
function entryMarkup() {
  function transform(parent: Parent) {
    parent.children = parent.children.flatMap((child): RootContent[] => {
      if (child.type !== "text") {
        if ("children" in child && child.type !== "link" && child.type !== "linkReference") transform(child);
        return [child];
      }
      const parts: RootContent[] = [];
      let cursor = 0;
      for (const match of child.value.matchAll(/\[\[([^\[\]|\n]+)(?:\|([^\[\]\n]+))?\]\]|==([^=\n]+)==/g)) {
        const [, name, label, marked] = match;
        const index = match.index!;
        if (index > cursor) parts.push({ type: "text", value: child.value.slice(cursor, index) });
        if (marked) {
          parts.push({ type: "text", value: marked, data: { hName: "mark" } });
        } else {
          parts.push({
            type: "link",
            url: "#entry:" + encodeURIComponent(name.trim()),
            children: [{ type: "text", value: label || name }],
          });
        }
        cursor = index + match[0].length;
      }
      if (!cursor) return [child];
      if (cursor < child.value.length) parts.push({ type: "text", value: child.value.slice(cursor) });
      return parts;
    });
  }
  return transform;
}

export default function MarkdownBody({ value, language, onResolve }: {
  value: string;
  language: Language;
  onResolve?: (target: string) => Promise<void>;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath, entryMarkup]}
      remarkRehypeOptions={language === "zh" ? { footnoteLabel: "脚注", footnoteBackLabel: "返回正文" } : {}}
      rehypePlugins={[[rehypeKatex, { trust: false, maxSize: 20, maxExpand: 500 }]]}
      disallowedElements={["img"]}
      components={{
        a: ({ node: _node, href, children, ...props }) => (
          <a {...props} href={href} onClick={(event) => {
            event.preventDefault();
            if (href?.startsWith("#entry:")) {
              let target;
              try { target = decodeURIComponent(href.slice(7)); }
              catch { return; }
              void onResolve?.(target);
            } else if (href?.startsWith("#user-content-fn")) {
              const anchor = document.getElementById(href.slice(1));
              if (anchor && event.currentTarget.closest(".notes-view")?.contains(anchor)) {
                anchor.scrollIntoView({ block: "nearest" });
              }
            }
          }}>{children}</a>
        ),
        table: ({ children }) => <div className="notes-table"><table>{children}</table></div>,
      }}
    >
      {value}
    </ReactMarkdown>
  );
}
