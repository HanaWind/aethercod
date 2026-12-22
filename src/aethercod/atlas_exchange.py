"""Opt-in, offline .aetherlink v1. No body, command, URI or local file path crosses the bridge."""

from __future__ import annotations

import hashlib
import json
import math
import sqlite3
from typing import TYPE_CHECKING, Any

from .models import new_uuid, normalize_uuid
from .repositories import atomic

if TYPE_CHECKING:
    from .ui.bridge_api import BridgeAPI

TYPES = {
    "角色": "person",
    "组织": "organization",
    "国家": "polity",
    "物品": "item",
    "种族": "species",
    "建筑": "place",
    "魔法设施": "place",
    "地点": "place",
    "事件": "event",
    "其他": "concept",
}
MAX_SIZE = 8 * 1024 * 1024
MAX_INT = 2**53 - 1


def _require(ok: Any, message: str = "地图消息格式不正确") -> None:
    if not ok:
        raise ValueError(message)


def _text(value: Any, limit: int = 256) -> bool:
    return (
        isinstance(value, str)
        and bool(value.strip())
        and len(value.encode("utf-16-le")) <= limit * 2
    )


def _revision(v: Any, minimum: int = 0) -> bool:
    return type(v) is int and minimum <= v <= MAX_INT


def _shared(a: Any) -> None:
    _require(
        isinstance(a, dict)
        and set(a) == {"id", "name", "summary", "category", "revision", "deleted"}
    )
    _require(
        _text(a["id"]) and normalize_uuid(a["id"]) == a["id"].replace("-", "").lower(),
        "请使用 Aethercod 词条 ID",
    )
    _require(
        _text(a["name"], 512)
        and isinstance(a["summary"], str)
        and len(a["summary"].encode("utf-16-le")) <= 131072,
        "名称或摘要过长或缺失",
    )
    _require(
        isinstance(a["category"], str)
        and a["category"] in TYPES
        and _revision(a["revision"])
        and type(a["deleted"]) is bool
    )


def parse(content: str) -> dict:
    _require(
        isinstance(content, str) and len(content.encode("utf-8")) <= MAX_SIZE, "交换文件超过 8 MiB"
    )
    data = json.loads(content.removeprefix("\ufeff"))
    _require(
        isinstance(data, dict)
        and set(data)
        <= {
            "protocol_version",
            "request_id",
            "project_id",
            "origin",
            "action",
            "payload",
            "revision",
            "book_id",
        }
    )
    _require(
        type(data.get("protocol_version")) is int
        and data["protocol_version"] == 1
        and data.get("origin") == "aetheratlas"
        and data.get("action") in ("proposal", "open_entity"),
        "仅接受 AetherAtlas v1 请求",
    )
    _require(
        _text(data.get("request_id"))
        and _text(data.get("project_id"))
        and _revision(data.get("revision"), 1)
    )
    _require("book_id" not in data or _text(data["book_id"]))
    body = data.get("payload")
    _require(isinstance(body, dict) and set(body) <= {"entity", "locations", "base", "focus"})
    _shared(body.get("entity"))
    if "base" in body:
        _shared(body["base"])
        _require(body["base"]["id"] == body["entity"]["id"])
    locations = body.get("locations")
    _require(isinstance(locations, list) and len(locations) <= 10000)
    seen = set()
    for loc in locations:
        _require(
            isinstance(loc, dict) and set(loc) == {"map_id", "feature_id", "name", "path", "metres"}
        )
        _require(
            _text(loc["map_id"])
            and _text(loc["feature_id"])
            and loc["feature_id"] not in seen
            and isinstance(loc["name"], str)
        )
        seen.add(loc["feature_id"])
        _require(isinstance(loc["path"], list) and all(isinstance(v, str) for v in loc["path"]))
        _require(
            isinstance(loc["metres"], list)
            and len(loc["metres"]) == 2
            and all(
                type(n) in (int, float) and abs(n) <= 1e100 and math.isfinite(n)
                for n in loc["metres"]
            )
        )
    _require(
        "focus" not in body or (_text(body["focus"]) and body["focus"] in seen),
        "请求的定位点未与该词条绑定",
    )
    return data


def _init(db: sqlite3.Connection) -> None:
    # Kept out of library JSON exports. No schema changes on preview or read-only access.
    db.execute("CREATE TABLE IF NOT EXISTS atlas_book(id TEXT PRIMARY KEY, seq INTEGER NOT NULL)")
    if not db.execute("SELECT id FROM atlas_book").fetchone():
        db.execute("INSERT INTO atlas_book VALUES(?,0)", (new_uuid(),))
    db.execute(
        "CREATE TABLE IF NOT EXISTS atlas_links(project TEXT, entity TEXT, rev INTEGER, request TEXT, last TEXT, PRIMARY KEY(project,entity))"
    )
    db.execute(
        "CREATE TABLE IF NOT EXISTS atlas_receipts(project TEXT, req TEXT, digest TEXT, seq INTEGER, reply TEXT, PRIMARY KEY(project,req))"
    )


def _bound(db: sqlite3.Connection) -> str:
    if not db.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='atlas_book'"
    ).fetchone():
        return ""
    row = db.execute("SELECT id FROM atlas_book").fetchone()
    return row[0] if row else ""


def _digest(request: dict) -> str:
    return hashlib.sha256(json.dumps(request, sort_keys=True).encode("ascii")).hexdigest()


def _inspect(
    api: BridgeAPI, db: sqlite3.Connection, request: dict, *, lookup: bool = False
) -> dict:
    book = _bound(db)
    _require(not request.get("book_id") or request["book_id"] == book, "请求属于另一份资料库")
    project = request["project_id"]
    body = request["payload"]
    entity = body["entity"]
    key = normalize_uuid(entity["id"])
    duplicate = old = None
    if book:
        duplicate = db.execute(
            "SELECT digest,reply FROM atlas_receipts WHERE project=? AND req=?",
            (project, request["request_id"]),
        ).fetchone()
        old = db.execute(
            "SELECT rev,last FROM atlas_links WHERE project=? AND entity=?", (project, key)
        ).fetchone()
    if lookup:
        duplicate = None
    elif duplicate:
        _require(duplicate[0] == _digest(request), "同一请求号携带了不同的内容")
    elif old:
        _require(request["revision"] > old[0], "较旧的请求已拒绝，请在地图中重新发起")
    local = api.get_entity(key, True)
    last = json.loads(old[1]) if old and old[1] else None
    if local:
        current = {
            **entity,
            "name": local["name"],
            "summary": local["summary"],
            "deleted": bool(local.get("deleted_at")),
            "revision": int(last["revision"]) if last else 0,
        }
        _shared(current)
    elif last or api.get_history(key):
        current = {**(last or entity), "deleted": True}
    else:
        current = None
    return {
        "project": project,
        "action": request["action"],
        "incoming": entity,
        "current": current,
        "base": body.get("base"),
        "locations": body["locations"],
        "focus": body.get("focus", ""),
        "duplicate": json.loads(duplicate[1]) if duplicate else None,
    }


def preview(api: BridgeAPI, db: sqlite3.Connection, content: str) -> dict:
    return _inspect(api, db, parse(content))


def _answer(
    db: sqlite3.Connection, req: dict, current: dict | None, focus: str, *, direct: bool = False
) -> dict:
    body = req["payload"]
    _require(
        not focus or any(m["feature_id"] == focus for m in body["locations"]), "没有对应的地图位置"
    )
    db.execute("UPDATE atlas_book SET seq=seq+1")
    book, seq = db.execute("SELECT id,seq FROM atlas_book").fetchone()
    entity = {**(current or body["entity"]), "revision": seq}
    _shared(entity)
    payload = {"entity": entity, "locations": [], "result": "ok" if current else "not_found"}
    if focus:
        payload["focus"] = focus
    reply = {
        "protocol_version": 1,
        "request_id": new_uuid(),
        "book_id": book,
        "origin": "aethercod",
        "project_id": req["project_id"],
        "action": "locate_entity",
        "revision": seq,
        "payload": payload,
    }
    if not direct:
        reply["reply_to"] = req["request_id"]
    db.execute(
        "INSERT OR REPLACE INTO atlas_links VALUES(?,?,?,?,?)",
        (
            req["project_id"],
            normalize_uuid(entity["id"]),
            req["revision"],
            json.dumps(req, ensure_ascii=False),
            json.dumps(entity, ensure_ascii=False) if current else None,
        ),
    )
    db.execute(
        "INSERT INTO atlas_receipts VALUES(?,?,?,?,?)",
        (
            req["project_id"],
            reply["request_id"] if direct else req["request_id"],
            _digest(req),
            seq,
            json.dumps(reply, ensure_ascii=False),
        ),
    )
    db.execute("DELETE FROM atlas_receipts WHERE seq<=?", (seq - 1024,))
    return reply


def apply_request(
    api: BridgeAPI,
    db: sqlite3.Connection,
    content: str,
    expected: dict | None,
    take: list[str],
    focus: str,
) -> dict:
    req = parse(content)
    with atomic(db):
        state = _inspect(api, db, req)
        if state["duplicate"]:
            return state["duplicate"]
        before = state["current"]
        _require(before == expected, "预览后词条已更改，请重新读取地图请求")
        incoming = state["incoming"]
        key = normalize_uuid(incoming["id"])
        _require(isinstance(take, list) and all(k in ("name", "summary") for k in take))
        _require(isinstance(focus, str))
        if take:
            _require(
                state["action"] == "proposal"
                and not incoming["deleted"]
                and not (before and before["deleted"]),
                "打开请求和已删除词条不能写入",
            )
            _require(before or "name" in take, "新建词条需要确认名称")
            row = api.get_entity(key) or api.create_entity(TYPES[incoming["category"]])
            row["id"] = key
            row.update({k: incoming[k] for k in take})
            saved = api.save_entity(row)
            before = {**incoming, "name": saved["name"], "summary": saved["summary"]}
        _init(db)
        return _answer(db, req, before, focus)


def links(db: sqlite3.Connection, entity: str) -> list[dict]:
    if not entity or not _bound(db):
        return []
    return [
        {"project": project, "locations": json.loads(req)["payload"]["locations"]}
        for project, req in db.execute(
            "SELECT project,request FROM atlas_links WHERE entity=? ORDER BY project",
            (normalize_uuid(entity),),
        )
    ]


def locate(api: BridgeAPI, db: sqlite3.Connection, project: str, entity: str, focus: str) -> dict:
    with atomic(db):
        _require(_bound(db), "请先在地图中发起绑定")
        row = db.execute(
            "SELECT request FROM atlas_links WHERE project=? AND entity=?",
            (project, normalize_uuid(entity)),
        ).fetchone()
        _require(row, "尚未建立地图关联")
        req = json.loads(row[0])
        state = _inspect(api, db, req, lookup=True)
        return _answer(db, req, state["current"], focus, direct=True)
