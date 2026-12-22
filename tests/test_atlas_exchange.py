from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from aethercod.ui.bridge_api import BridgeAPI
from aethercod.models import new_uuid


@pytest.fixture
def atlas(tmp_path):
    api = BridgeAPI()
    api.create_project(str(tmp_path / "isles.aethercod"), "海岛", "星历")
    yield api
    api.close_project()


def request(key, seq=1, action="proposal", name="雾港"):
    return json.dumps(
        {
            "protocol_version": 1,
            "origin": "aetheratlas",
            "request_id": new_uuid(),
            "project_id": "isles",
            "revision": seq,
            "action": action,
            "payload": {
                "entity": {
                    "name": name,
                    "id": key,
                    "summary": "行会辖区",
                    "category": "地点",
                    "deleted": False,
                    "revision": seq,
                },
                "locations": [
                    {
                        "map_id": "isles",
                        "feature_id": "harbor",
                        "name": "雾港",
                        "path": ["群岛"],
                        "metres": [2.4, -37.5],
                    }
                ],
            },
        }
    )


def test_preview_does_not_create_and_offline_replay_after_restart(atlas, tmp_path):
    key = new_uuid()
    content = request(key)
    preview = atlas.atlas_preview(content)
    assert preview["current"] is None and not atlas.get_entity(key)
    assert not atlas._conn.execute(
        "SELECT 1 FROM sqlite_master WHERE name LIKE 'atlas_%'"
    ).fetchone()
    reply = atlas.atlas_apply(content, None, ["name", "summary"], "harbor")
    assert reply["payload"]["focus"] == "harbor"
    assert reply["payload"]["entity"]["id"] == key
    assert atlas.get_entity(key)["type_id"] == "place"
    atlas.close_project()
    atlas.open_project(str(tmp_path / "isles.aethercod"))
    assert atlas.atlas_apply(content, None, []) == reply
    assert len(atlas.get_history(key)) == 1
    assert atlas.atlas_links(key)[0]["locations"][0]["metres"] == [2.4, -37.5]
    response = atlas.atlas_locate("isles", key, "harbor")
    assert "reply_to" not in response and response["revision"] > reply["revision"]
    assert response["book_id"] == reply["book_id"]
    target = tmp_path / "Locate.aetherlink"
    atlas._window = SimpleNamespace(create_file_dialog=lambda *a, **kw: [str(target)])
    assert atlas.atlas_export(response["request_id"])
    assert json.loads(target.read_text("utf-8")) == response
    atlas._window = None


def test_proposals_preserve_body_and_require_current_preview(atlas):
    row = atlas.create_entity("person")
    row.update(name="艾琳", notes="这段正文不应离开资料库", summary="初稿", aliases=["娜娜"])
    key = atlas.save_entity(row)["id"]
    content = request(key)
    first = atlas.atlas_preview(content)
    assert "notes" not in first["current"]
    row = atlas.get_entity(key)
    row["name"] = "瑟琳"
    atlas.save_entity(row)
    with pytest.raises(ValueError, match="预览后"):
        atlas.atlas_apply(content, first["current"], ["name"])
    second = atlas.atlas_preview(content)
    result = atlas.atlas_apply(content, second["current"], ["summary"])
    changed = atlas.get_entity(key)
    assert changed["notes"] == row["notes"] and changed["aliases"] == row["aliases"]
    assert changed["name"] == "瑟琳" and changed["summary"] == "行会辖区"
    assert "正文" not in json.dumps(result, ensure_ascii=False)
    assert "notes" not in result["payload"]["entity"]
    assert atlas.delete_entity(key)
    assert atlas.atlas_locate("isles", key)["payload"]["entity"]["deleted"]
    gone = request(key, 2)
    state = atlas.atlas_preview(gone)
    with pytest.raises(ValueError, match="已删除"):
        atlas.atlas_apply(gone, state["current"], ["name"])
    assert atlas.atlas_apply(gone, state["current"], [])["payload"]["entity"]["deleted"]
    assert not atlas.get_entity(key)


def test_unknown_open_does_not_create_and_rollback(atlas):
    key = new_uuid()
    content = request(key, action="open_entity")
    with pytest.raises(ValueError, match="打开"):
        atlas.atlas_apply(content, None, ["name"])
    assert atlas.atlas_apply(content, None, [])["payload"]["result"] == "not_found"
    with pytest.raises(ValueError, match="位置"):
        atlas.atlas_apply(request(key, 2), None, ["name"], "elsewhere")
    assert not atlas.get_entity(key)


def test_reject_duplicate_mutation_stale_wrong_library_and_untrusted_actions(atlas):
    key = new_uuid()
    content = request(key, 4)
    atlas.atlas_apply(content, None, ["name"])
    with pytest.raises(ValueError, match="同一请求号"):
        atlas.atlas_preview(content.replace("harbor", "forest"))
    with pytest.raises(ValueError, match="较旧"):
        atlas.atlas_preview(request(key, 3))
    for change in [
        {"action": "run"},
        {"origin": "aethercod"},
        {"book_id": "another"},
        {"revision": False},
        {"protocol_version": 3},
        {"cmd": "arbitrary"},
    ]:
        with pytest.raises(ValueError):
            atlas.atlas_preview(json.dumps({**json.loads(request(key, 5)), **change}))
    atlas.set_read_only(True)
    assert atlas.atlas_preview(request(key, 5))["current"]
    with pytest.raises(PermissionError):
        atlas.atlas_apply(request(key, 5), None, [])
