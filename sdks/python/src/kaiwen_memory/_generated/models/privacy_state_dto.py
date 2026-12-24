from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Self, TypeVar

from attrs import define as _attrs_define
from attrs import field as _attrs_field

T = TypeVar("T", bound="PrivacyStateDto")


@_attrs_define
class PrivacyStateDto:
    """Two opaque values, compared for equality only. They are no secrets, credentials or counters.

    Attributes:
        privacy_token (str): Another value means that something of this workspace was redacted or purged, or that the
            caller's own grant changed: discard everything held of the workspace. It does not change
            with ordinary edits or with the sharing policy.
        vault_token (str): Another value means another vault (a restore or a replacement): discard everything held.
    """

    privacy_token: str
    vault_token: str
    additional_properties: dict[str, Any] = _attrs_field(init=False, factory=dict)

    def to_dict(self) -> dict[str, Any]:
        privacy_token = self.privacy_token

        vault_token = self.vault_token

        field_dict: dict[str, Any] = {}
        field_dict.update(self.additional_properties)
        field_dict.update(
            {
                "privacy_token": privacy_token,
                "vault_token": vault_token,
            }
        )

        return field_dict

    @classmethod
    def from_dict(cls, src_dict: Mapping[str, Any]) -> Self:
        d = dict(src_dict)
        privacy_token = d.pop("privacy_token")

        vault_token = d.pop("vault_token")

        privacy_state_dto = cls(
            privacy_token=privacy_token,
            vault_token=vault_token,
        )

        privacy_state_dto.additional_properties = d
        return privacy_state_dto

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
