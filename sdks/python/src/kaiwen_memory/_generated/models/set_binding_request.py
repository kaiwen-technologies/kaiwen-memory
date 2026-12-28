from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Self, TypeVar, cast

from attrs import define as _attrs_define

from ..types import UNSET, Unset

T = TypeVar("T", bound="SetBindingRequest")


@_attrs_define
class SetBindingRequest:
    """
    Attributes:
        destination (str): `local`, a registered provider name, or `none`.
        principal_id (str):
        projects (list[str] | Unset): The projects an AGENT principal may work in: ids of projects of this workspace,
            `general`
            (read the records that belong to no project), or `*` alone (the whole workspace, writing
            records without a project included). The list replaces the scope; an empty list takes
            every project away. Left out: the scope stays as it is, and an agent that never had one
            is given nothing.
    """

    destination: str
    principal_id: str
    projects: list[str] | Unset = UNSET

    def to_dict(self) -> dict[str, Any]:
        destination = self.destination

        principal_id = self.principal_id

        projects: list[str] | Unset = UNSET
        if not isinstance(self.projects, Unset):
            projects = self.projects

        field_dict: dict[str, Any] = {}

        field_dict.update(
            {
                "destination": destination,
                "principal_id": principal_id,
            }
        )
        if projects is not UNSET:
            field_dict["projects"] = projects

        return field_dict

    @classmethod
    def from_dict(cls, src_dict: Mapping[str, Any]) -> Self:
        d = dict(src_dict)
        destination = d.pop("destination")

        principal_id = d.pop("principal_id")

        projects = cast(list[str], d.pop("projects", UNSET))

        set_binding_request = cls(
            destination=destination,
            principal_id=principal_id,
            projects=projects,
        )

        return set_binding_request
