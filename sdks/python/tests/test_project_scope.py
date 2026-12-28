"""Contract 1.7.0 (ADR-0066): the project scope of an agent. What an older SDK sends, and what an
older daemon answers, must neither widen nor drop anything silently."""

from kaiwen_memory._generated.models.set_binding_request import SetBindingRequest
from kaiwen_memory._generated.models.sharing_policy_dto import SharingPolicyDto
from kaiwen_memory._generated.types import UNSET

POLICY = {"revision": 1, "providers": {}, "bindings": {}, "labels": {}}


def test_a_request_without_projects_does_not_send_the_field():
    # "left out" keeps the scope; an empty list takes every project away: never one for the other
    r = SetBindingRequest(principal_id="p", destination="external")
    assert r.projects is UNSET
    assert r.to_dict() == {"principal_id": "p", "destination": "external"}
    assert SetBindingRequest(principal_id="p", destination="external", projects=[]).to_dict()["projects"] == []


def test_the_scopes_of_a_policy_are_read_and_may_be_missing():
    sent = {**POLICY, "project_scopes": {"p": ["general", "prj_1"], "q": []}}
    assert SharingPolicyDto.from_dict(sent).project_scopes.to_dict() == sent["project_scopes"]
    assert SharingPolicyDto.from_dict(dict(POLICY)).project_scopes is UNSET
