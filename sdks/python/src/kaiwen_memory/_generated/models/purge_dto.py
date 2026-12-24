from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Self, TypeVar, cast

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..types import UNSET, Unset

T = TypeVar("T", bound="PurgeDto")


@_attrs_define
class PurgeDto:
    """
    Attributes:
        candidate_checkpoints (list[str]):
        candidate_events (list[str]):
        checkpoints (int):
        cleaned (bool): Write-ahead log emptied and purge ledger written; if false, restart the daemon.
        commits (int):
        dependents (list[str]): Resting on a redacted memory: marked for review, text kept.
        derived_memories (list[str]): Possibly derived from what is redacted; NOT redacted unless named.
        dry_run (bool):
        events (int):
        memories (list[str]):
        operations (int):
        sessions (list[str]):
        tags (int):
        token (str):
        unidentified_sessions (list[str]): Purged sessions whose client conversation is unknown and therefore NOT
            blocked.
        candidate_commits (list[str] | Unset): Commits whose message quotes a selected memory, by its id or a title it
            had. NOT redacted
            unless named in `commit_ids`. Paraphrases and quoted content are not found.
        candidate_tags (list[str] | Unset): Names of tags that quote one. NOT redacted unless named in `tags`. They are
            not stored, so
            a repeated confirmation answers without them.
        redaction_id (None | str | Unset):
        uncovered_branch_commits (int | Unset): Branch commits that quote one. They cannot be named: their text stays.
    """

    candidate_checkpoints: list[str]
    candidate_events: list[str]
    checkpoints: int
    cleaned: bool
    commits: int
    dependents: list[str]
    derived_memories: list[str]
    dry_run: bool
    events: int
    memories: list[str]
    operations: int
    sessions: list[str]
    tags: int
    token: str
    unidentified_sessions: list[str]
    candidate_commits: list[str] | Unset = UNSET
    candidate_tags: list[str] | Unset = UNSET
    redaction_id: None | str | Unset = UNSET
    uncovered_branch_commits: int | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        candidate_checkpoints = self.candidate_checkpoints

        candidate_events = self.candidate_events

        checkpoints = self.checkpoints

        cleaned = self.cleaned

        commits = self.commits

        dependents = self.dependents

        derived_memories = self.derived_memories

        dry_run = self.dry_run

        events = self.events

        memories = self.memories

        operations = self.operations

        sessions = self.sessions

        tags = self.tags

        token = self.token

        unidentified_sessions = self.unidentified_sessions

        candidate_commits: list[str] | Unset = UNSET
        if not isinstance(self.candidate_commits, Unset):
            candidate_commits = self.candidate_commits

        candidate_tags: list[str] | Unset = UNSET
        if not isinstance(self.candidate_tags, Unset):
            candidate_tags = self.candidate_tags

        redaction_id: None | str | Unset
        if isinstance(self.redaction_id, Unset):
            redaction_id = UNSET
        else:
            redaction_id = self.redaction_id

        uncovered_branch_commits = self.uncovered_branch_commits

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "candidate_checkpoints": candidate_checkpoints,
                "candidate_events": candidate_events,
                "checkpoints": checkpoints,
                "cleaned": cleaned,
                "commits": commits,
                "dependents": dependents,
                "derived_memories": derived_memories,
                "dry_run": dry_run,
                "events": events,
                "memories": memories,
                "operations": operations,
                "sessions": sessions,
                "tags": tags,
                "token": token,
                "unidentified_sessions": unidentified_sessions,
            }
        )
        if candidate_commits is not UNSET:
            field_dict["candidate_commits"] = candidate_commits
        if candidate_tags is not UNSET:
            field_dict["candidate_tags"] = candidate_tags
        if redaction_id is not UNSET:
            field_dict["redaction_id"] = redaction_id
        if uncovered_branch_commits is not UNSET:
            field_dict["uncovered_branch_commits"] = uncovered_branch_commits

        return field_dict

    @classmethod
    def from_dict(cls, src_dict: Mapping[str, Any]) -> Self:
        d = dict(src_dict)
        candidate_checkpoints = cast(list[str], d.pop("candidate_checkpoints"))

        candidate_events = cast(list[str], d.pop("candidate_events"))

        checkpoints = d.pop("checkpoints")

        cleaned = d.pop("cleaned")

        commits = d.pop("commits")

        dependents = cast(list[str], d.pop("dependents"))

        derived_memories = cast(list[str], d.pop("derived_memories"))

        dry_run = d.pop("dry_run")

        events = d.pop("events")

        memories = cast(list[str], d.pop("memories"))

        operations = d.pop("operations")

        sessions = cast(list[str], d.pop("sessions"))

        tags = d.pop("tags")

        token = d.pop("token")

        unidentified_sessions = cast(list[str], d.pop("unidentified_sessions"))

        candidate_commits = cast(list[str], d.pop("candidate_commits", UNSET))

        candidate_tags = cast(list[str], d.pop("candidate_tags", UNSET))

        def _parse_redaction_id(data: object) -> None | str | Unset:
            if data is None:
                return data
            if isinstance(data, Unset):
                return data
            return cast(None | str | Unset, data)

        redaction_id = _parse_redaction_id(d.pop("redaction_id", UNSET))

        uncovered_branch_commits = d.pop("uncovered_branch_commits", UNSET)

        purge_dto = cls(
            candidate_checkpoints=candidate_checkpoints,
            candidate_events=candidate_events,
            checkpoints=checkpoints,
            cleaned=cleaned,
            commits=commits,
            dependents=dependents,
            derived_memories=derived_memories,
            dry_run=dry_run,
            events=events,
            memories=memories,
            operations=operations,
            sessions=sessions,
            tags=tags,
            token=token,
            unidentified_sessions=unidentified_sessions,
            candidate_commits=candidate_commits,
            candidate_tags=candidate_tags,
            redaction_id=redaction_id,
            uncovered_branch_commits=uncovered_branch_commits,
        )

        purge_dto.additional_properties = d
        return purge_dto

    @property
    def additional_keys(self) -> list[str]:
        return list(self.additional_properties.keys())

    def __getitem__(self, key: str) -> Any:
        return self.additional_properties[key]

    def __setitem__(self, key: str, value: Any) -> None:
        self.additional_properties[key] = value

    def __delitem__(self, key: str) -> None:
        del self.additional_properties[key]

    def __contains__(self, key: str) -> bool:
        return key in self.additional_properties
