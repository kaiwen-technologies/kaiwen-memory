"""Contract 1.2.0 facts the SDK relies on (mock transport + the canonical catalogue)."""

from __future__ import annotations

import json
from pathlib import Path

import httpx2
import pytest

import kaiwen_memory as kwm
from kaiwen_memory import _catalogue

from helpers import MEMORY, Recorder, json_response, sync_client

pytestmark = pytest.mark.mock

CAT = json.loads((Path(__file__).resolve().parents[3] / "contracts" / "api-catalogue.json").read_text(encoding="utf-8"))


def test_pagination_block_agrees_with_the_table():
    cursor = sorted(k for k, v in _catalogue.OPERATIONS.items() if v[6])
    assert cursor == sorted(CAT["pagination"]["cursor_pages"])
    for op in CAT["pagination"]["unbounded_lists"]:
        assert not _catalogue.OPERATIONS[op][6], op


def test_next_cursor_null_ends_the_walk():
    rec = Recorder(json_response(200, {"items": [MEMORY], "next_cursor": "c1"}), json_response(200, {"items": [MEMORY], "next_cursor": None}))
    with sync_client(rec) as c:
        assert len(list(c.memories.iter_memories("ws_1", max_items=10, page_size=1))) == 2
    assert len(rec.requests) == 2


def test_evidence_kind_is_the_closed_enum():
    rec = Recorder(json_response(200, {}))
    with sync_client(rec) as c, pytest.raises(ValueError):
        c.evidence.add("ws_1", "m1", kind="not_a_kind", reference="r")
    assert not rec.requests


# --- contract 1.3.0 is additive: a daemon of 1.2.x neither knows `commit_ids` nor sends its candidates

PLAN_120 = {
    "dry_run": True, "redaction_id": None, "token": "tok", "sessions": [], "events": 0, "checkpoints": 0,
    "memories": ["mem_1"], "commits": 1, "operations": 0, "tags": 0, "derived_memories": [], "candidate_events": [],
    "candidate_checkpoints": [], "dependents": [], "unidentified_sessions": [], "cleaned": False,
}


def test_a_redaction_works_with_a_daemon_older_than_130():
    rec = Recorder(json_response(200, PLAN_120))
    with sync_client(rec) as c:
        plan = c.redactions.plan("ws_1", memory_ids=["mem_1"])
        assert plan.token == "tok"
        c.redactions.confirm(plan)
        c.sessions.plan_purge("ws_1", "ses_1")
    assert len(rec.requests) == 3
    assert all("commit_ids" not in json.loads(r.content) for r in rec.requests)


def test_named_commits_are_sent_with_the_plan_and_its_confirmation():
    rec = Recorder(json_response(200, {**PLAN_120, "candidate_commits": ["c_2"], "candidate_tags": [], "uncovered_branch_commits": 0}))
    with sync_client(rec) as c:
        plan = c.redactions.plan("ws_1", commit_ids=["c_1"])
        assert plan.preview.candidate_commits == ["c_2"]
        c.redactions.confirm(plan)
    assert [json.loads(r.content)["commit_ids"] for r in rec.requests] == [["c_1"], ["c_1"]]
