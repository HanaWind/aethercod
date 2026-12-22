import { useEffect, useRef, useState } from "react";
import { Link2, X } from "lucide-react";
import {
  desktopApi,
  type AtlasRequest,
  type AtlasReceipt,
  type AtlasLink,
  type AtlasMarker,
} from "./api";
import { useModal } from "./useModal";
import "./atlas-dialog.css";

type Props = {
  selected: string;
  name: string;
  en: boolean;
  writable: boolean;
  close: () => void;
  reveal: (id: string) => Promise<void>;
};

export function AtlasDialog({
  selected,
  name,
  en,
  writable,
  close,
  reveal,
}: Props) {
  const t = (zh: string, eng: string) => (en ? eng : zh);
  const [busy, wait] = useState(false);
  const [feedback, note] = useState("");
  const [request, preview] = useState<AtlasRequest>();
  const [receipt, setReceipt] = useState<AtlasReceipt>();
  const [project, pick] = useState("");
  const [links, setLinks] = useState<AtlasLink[]>([]);
  const [focus, locate] = useState("");
  const [take, setTake] = useState<string[]>([]);
  const api = desktopApi()!;
  const file = useRef<HTMLInputElement>(null);
  const content = useRef("");
  const modal = useModal<HTMLDivElement>(true, () => {
    if (!busy) close();
  });
  useEffect(() => {
    let cancelled = false;
    if (selected)
      api
        .atlas_links(selected)
        .then((list) => {
          if (!cancelled) {
            setLinks(list);
            pick(list[0]?.project || "");
          }
        })
        .catch((e) => {
          if (!cancelled) note(String(e));
        });
    return () => {
      cancelled = true;
    };
  }, [api, selected]);
  const perform = async (action: () => Promise<void>) => {
    wait(true);
    note("");
    try {
      await action();
    } catch (e) {
      note(String(e));
    } finally {
      wait(false);
    }
  };
  const send = async (res: AtlasReceipt) => {
    const saved = await api.atlas_export(res.request_id);
    note(
      saved
        ? t(
            "请在 AetherAtlas 的世界志中读取回复。",
            "Open the reply in the AetherAtlas gazetteer.",
          )
        : t(
            "保存已取消。可重新写出同一回复。",
            "Save cancelled. You can export this reply again.",
          ),
    );
  };
  const locations = (markers: AtlasMarker[]) => (
    <label>
      {t("地图位置", "Map location")}
      <select
        aria-label={t("地图位置", "Map location")}
        value={focus}
        onChange={(e) => locate(e.target.value)}
        disabled={busy}
      >
        <option value="">
          {t("在地图端选择位置", "Choose in AetherAtlas")}
        </option>
        {markers.map((m) => (
          <option key={m.feature_id} value={m.feature_id}>
            {[...m.path, m.name].join(" › ")} ·{" "}
            {m.metres.map((n) => n.toFixed(1)).join(", ")} m
          </option>
        ))}
      </select>
    </label>
  );
  const canChange =
    request?.action === "proposal" &&
    !request.duplicate &&
    !request.incoming.deleted &&
    !request.current?.deleted &&
    writable;
  const create = canChange && !request?.current;
  const accept = async () => {
    if (!request) return;
    const res = await api.atlas_apply(
      content.current,
      request.current,
      take,
      focus,
    );
    setReceipt(res);
    if (res.payload.result === "ok" && !res.payload.entity.deleted)
      await reveal(res.payload.entity.id);
  };
  return (
    <div className="modal-scrim atlas-scrim">
      <div
        className="create-dialog atlas-dialog"
        {...modal}
        aria-labelledby="atlas-title"
      >
        <div className="dialog-heading">
          <div>
            <Link2 size={17} />
            <strong id="atlas-title">{t("地图互通", "Map exchange")}</strong>
          </div>
          <button
            className="icon-button"
            aria-label={t("关闭", "Close")}
            onClick={close}
            disabled={busy}
          >
            <X size={16} />
          </button>
        </div>
        <p>
          {t(
            "读取 AetherAtlas 的 .aetherlink 文件。只交换名称、摘要与定位信息，正文留在资料库中。",
            "Read an AetherAtlas .aetherlink file. Only names, summaries and location references are exchanged. The article body stays here.",
          )}
        </p>
        {!writable && (
          <p>
            {t(
              "只读模式可以预览或打开，无法写入回复。",
              "Read-only mode allows preview and opening an entry.",
            )}
          </p>
        )}
        <input
          hidden
          aria-label={t("地图请求", "Map request")}
          ref={file}
          type="file"
          accept=".aetherlink"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            void perform(async () => {
              preview(undefined);
              setReceipt(undefined);
              locate("");
              setTake([]);
              if (f.size > 8 * 1024 * 1024)
                throw Error(t("文件超过 8 MiB", "File exceeds 8 MiB"));
              content.current = await f.text();
              const row = await api.atlas_preview(content.current);
              preview(row);
              locate(row.focus);
              if (row.duplicate)
                note(
                  t(
                    "已处理过，可重新写出原回复。",
                    "Already processed. You can export the original reply.",
                  ),
                );
            });
          }}
        />
        <button
          className="secondary-button"
          data-initial-focus
          disabled={busy}
          onClick={() => file.current?.click()}
        >
          {t("读取地图请求", "Read map request")}
        </button>
        {!receipt && request && (
          <>
            <strong>
              {request.action === "proposal"
                ? t("更新提议", "Update proposal")
                : t("打开词条", "Open entry")}{" "}
              · {request.incoming.name}
            </strong>
            <small>
              {request.incoming.id} · {request.project}
            </small>
            {request.current?.deleted ? (
              <p>
                {t(
                  "此词条已删除。确认将报告删除状态。",
                  "This entry has been deleted. Confirmation will report that status.",
                )}
              </p>
            ) : (
              !request.current && (
                <p>
                  {create
                    ? t(
                        "资料库中没有该词条。勾选名称可按地图 ID 新建，或保持空选并回复未找到。",
                        "No entry found. Select the name to create it with the same ID or leave all fields unchecked to report it missing.",
                      )
                    : t("资料库中没有该词条。", "Entry not found.")}
                </p>
              )
            )}
            {(["name", "summary"] as const).map((k) => {
              const ours = request.current?.[k],
                theirs = request.incoming[k],
                base = request.base?.[k];
              const conflict =
                ours !== undefined &&
                ours !== base &&
                theirs !== base &&
                ours !== theirs;
              return (
                <div className="atlas-comparison" key={k}>
                  <strong>
                    {k === "name" ? t("名称", "Name") : t("摘要", "Summary")}
                    {conflict && t(" · 冲突", " · Conflict")}
                  </strong>
                  {base !== undefined && (
                    <small>
                      {t("上次同步", "Baseline")} · {base || "—"}
                    </small>
                  )}
                  <p>
                    {t("资料库", "Library")} · {ours || "—"}
                  </p>
                  <p>
                    {t("地图", "Map")} · {theirs || "—"}
                  </p>
                  {canChange && (
                    <label>
                      <input
                        type="checkbox"
                        checked={take.includes(k)}
                        onChange={(e) =>
                          setTake(
                            e.target.checked
                              ? [...take, k]
                              : take.filter((v) => v !== k),
                          )
                        }
                      />
                      {t("采用地图", "Use map ")}
                      {k === "name" ? t("名称", "name") : t("摘要", "summary")}
                    </label>
                  )}
                </div>
              );
            })}
            {!request.duplicate && locations(request.locations)}
            <div className="dialog-actions">
              {request.current && !request.current.deleted && (
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      await reveal(request.incoming.id);
                      close();
                    })
                  }
                >
                  {t("仅打开", "Open only")}
                </button>
              )}
              {writable && (
                <button
                  className="primary-button"
                  disabled={
                    busy || !!(create && take.length && !take.includes("name"))
                  }
                  onClick={() => void perform(accept)}
                >
                  {request.duplicate
                    ? t("取回原回复", "Retrieve reply")
                    : take.length
                      ? create
                        ? t("确认新建并打开", "Create and open")
                        : t("确认所选字段并打开", "Apply and open")
                      : t(
                          "保持原值并生成回复",
                          "Keep library values and reply",
                        )}
                </button>
              )}
            </div>
          </>
        )}
        {!request && !receipt && selected && (
          <>
            <strong>
              {t("在地图中显示", "Show on map")} · {name}
            </strong>
            {links.length ? (
              <>
                {links.length > 1 && (
                  <select
                    value={project}
                    onChange={(e) => {
                      pick(e.target.value);
                      locate("");
                    }}
                  >
                    {links.map((l) => (
                      <option key={l.project}>{l.project}</option>
                    ))}
                  </select>
                )}
                {locations(
                  links.find((l) => l.project === project)?.locations ?? [],
                )}
                <button
                  className="primary-button"
                  disabled={busy || !writable}
                  onClick={() =>
                    void perform(async () => {
                      const res = await api.atlas_locate(
                        project,
                        selected,
                        focus,
                      );
                      setReceipt(res);
                      await send(res);
                    })
                  }
                >
                  {t("在地图中显示", "Show on map")}
                </button>
              </>
            ) : (
              <p>
                {t(
                  "请从地图的世界志发起一次关联请求。",
                  "Initiate a link in the AetherAtlas gazetteer first.",
                )}
              </p>
            )}
          </>
        )}
        {receipt && (
          <>
            <strong>
              {receipt.payload.entity.name} ·{" "}
              {receipt.payload.result === "not_found"
                ? t("未找到", "Not found")
                : receipt.payload.entity.deleted
                  ? t("已删除", "Deleted")
                  : t("回复已就绪", "Reply ready")}
            </strong>
            <button
              className="primary-button"
              disabled={busy}
              onClick={() => void perform(() => send(receipt))}
            >
              {t("写出地图回复", "Export map reply")}
            </button>
          </>
        )}
        <div role="status">{feedback}</div>
      </div>
    </div>
  );
}
