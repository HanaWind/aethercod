"""Resolve links in note text consistently for navigation, backlinks and validation."""

from __future__ import annotations

from collections.abc import Iterator
from functools import cached_property
import re
import sqlite3

from .models import normalize_text, normalize_uuid

_FENCE = re.compile(r"^ {0,3}(~{3,}|`{3,}|\${2,})(.*)$")
_INLINE = re.compile(
    r"(?<!`)(?P<code>`++)(?!`).*?(?<!`)(?P=code)(?!`)"
    r"|(?<![\\$])(?P<math>\$++)[^$]+(?P=math)(?!\$)"
    r"|\[\[(?P<target>[^\[\]|]+)(?:\|[^\[\]]+)?\]\]"
)


def note_links(notes: str) -> Iterator[str]:
    """Skip literal code and math examples, including unclosed fenced blocks."""
    if "[[" not in notes:
        return
    fence = ""
    for line in notes.splitlines():
        marker = _FENCE.match(line)
        if fence:
            if marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = ""
            continue
        if marker and not (marker[1].startswith("$") and marker[1] in marker[2]):
            fence = marker[1]
            continue
        if "[[" not in line:
            continue
        for match in _INLINE.finditer(line):
            if match["target"] and (token := match["target"].strip()):
                yield token


class NoteTargets:
    """Index text targets once per scan. UUID-only notes need no name queries."""

    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    @cached_property
    def _names(self) -> dict[str, str]:
        names: dict[str, str] = {}
        # Match the repository's redirect > alias > display name priority.
        # Break ties independently of insertion order and ignore deleted rows.
        for query in (
            "SELECT a.normalized, e.id FROM alias_redirects a JOIN entities e ON e.id=a.entity_id "
            "WHERE e.deleted_at IS NULL",
            "SELECT a.normalized, e.id FROM entity_aliases a JOIN entities e ON e.id=a.entity_id "
            "WHERE e.deleted_at IS NULL ORDER BY e.id",
            "SELECT name, id FROM entities WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE, id",
        ):
            for text, entity_id in self.conn.execute(query):
                names.setdefault(normalize_text(text), entity_id)
        return names

    def resolve_id(self, token: str) -> str | None:
        try:
            return normalize_uuid(token)
        except ValueError:
            return self._names.get(normalize_text(token))
