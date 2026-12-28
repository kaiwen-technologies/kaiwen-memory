from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, Self, TypeVar

from attrs import define as _attrs_define
from attrs import field as _attrs_field

from ..types import UNSET, Unset

if TYPE_CHECKING:
    from ..models.sharing_policy_dto_bindings import SharingPolicyDtoBindings
    from ..models.sharing_policy_dto_labels import SharingPolicyDtoLabels
    from ..models.sharing_policy_dto_project_scopes import SharingPolicyDtoProjectScopes
    from ..models.sharing_policy_dto_providers import SharingPolicyDtoProviders


T = TypeVar("T", bound="SharingPolicyDto")


@_attrs_define
class SharingPolicyDto:
    """
    Attributes:
        bindings (SharingPolicyDtoBindings):
        labels (SharingPolicyDtoLabels):
        providers (SharingPolicyDtoProviders):
        revision (int):
        project_scopes (SharingPolicyDtoProjectScopes | Unset): Agent principal to the projects it may work in, as in
            `SetBindingRequest.projects`. An
            agent that is not named here was never given a scope and gets nothing.
    """

    bindings: SharingPolicyDtoBindings
    labels: SharingPolicyDtoLabels
    providers: SharingPolicyDtoProviders
    revision: int
    project_scopes: SharingPolicyDtoProjectScopes | Unset = UNSET
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        bindings = self.bindings.to_dict()

        labels = self.labels.to_dict()

        providers = self.providers.to_dict()

        revision = self.revision

        project_scopes: dict[str, Any] | Unset = UNSET
        if not isinstance(self.project_scopes, Unset):
            project_scopes = self.project_scopes.to_dict()

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "bindings": bindings,
                "labels": labels,
                "providers": providers,
                "revision": revision,
            }
        )
        if project_scopes is not UNSET:
            field_dict["project_scopes"] = project_scopes

        return field_dict

    @classmethod
    def from_dict(cls, src_dict: Mapping[str, Any]) -> Self:
        from ..models.sharing_policy_dto_bindings import SharingPolicyDtoBindings
        from ..models.sharing_policy_dto_labels import SharingPolicyDtoLabels
        from ..models.sharing_policy_dto_project_scopes import (
            SharingPolicyDtoProjectScopes,
        )
        from ..models.sharing_policy_dto_providers import SharingPolicyDtoProviders

        d = dict(src_dict)
        bindings = SharingPolicyDtoBindings.from_dict(d.pop("bindings"))

        labels = SharingPolicyDtoLabels.from_dict(d.pop("labels"))

        providers = SharingPolicyDtoProviders.from_dict(d.pop("providers"))

        revision = d.pop("revision")

        _project_scopes = d.pop("project_scopes", UNSET)
        project_scopes: SharingPolicyDtoProjectScopes | Unset
        if isinstance(_project_scopes, Unset):
            project_scopes = UNSET
        else:
            project_scopes = SharingPolicyDtoProjectScopes.from_dict(_project_scopes)

        sharing_policy_dto = cls(
            bindings=bindings,
            labels=labels,
            providers=providers,
            revision=revision,
            project_scopes=project_scopes,
        )

        sharing_policy_dto.additional_properties = d
        return sharing_policy_dto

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
