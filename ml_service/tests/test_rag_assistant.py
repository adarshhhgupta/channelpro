import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest  # noqa: E402

from rag_assistant import DOCUMENTS_KB, GroundedRagAssistant, UNAVAILABLE_ANSWER  # noqa: E402


class FakeClient:
    """Mimics anthropic.Anthropic().messages.create returning a submit_answer tool call."""

    def __init__(self, tool_input=None, raises=None):
        self.calls = []
        self._tool_input = tool_input
        self._raises = raises
        self.messages = SimpleNamespace(create=self._create)

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        if self._raises:
            raise self._raises
        return SimpleNamespace(content=[SimpleNamespace(type="tool_use", input=self._tool_input)])


def test_retrieve_prefers_matching_chunks():
    chunks = GroundedRagAssistant.retrieve("damaged goods return policy")
    assert chunks[0]["section_title"] == "Return & Exchange Policy"


def test_retrieve_falls_back_to_all_chunks_when_no_match():
    assert GroundedRagAssistant.retrieve("zzzz qqqq") == DOCUMENTS_KB


def test_grounded_answer_builds_citations_from_chunk_ids():
    client = FakeClient({"answer": "Report within 72 hours.", "grounded": True, "cited_chunk_ids": [0]})
    out = GroundedRagAssistant(client=client).answer_question("damaged goods return policy")
    assert out["grounded"] is True
    assert out["answer"] == "Report within 72 hours."
    assert out["citations"] == [{"source": "Distributor Policy Manual 2026.pdf", "section": "Return & Exchange Policy"}]
    # context actually sent to the model, and the question is in the prompt
    prompt = client.calls[0]["messages"][0]["content"]
    assert "[chunk 0]" in prompt and "damaged goods return policy" in prompt
    assert client.calls[0]["tool_choice"]["name"] == "submit_answer"


def test_invalid_or_out_of_range_chunk_ids_are_dropped():
    client = FakeClient({"answer": "x", "grounded": True, "cited_chunk_ids": [99, -1, "a"]})
    out = GroundedRagAssistant(client=client).answer_question("damaged goods")
    assert out["grounded"] is False
    assert out["citations"] == []


def test_ungrounded_answer_has_no_citations():
    client = FakeClient({"answer": "Not in the docs.", "grounded": False, "cited_chunk_ids": [0]})
    out = GroundedRagAssistant(client=client).answer_question("what is the weather")
    assert out["grounded"] is False
    assert out["citations"] == []


def test_llm_failure_returns_unavailable_not_fake_answer():
    client = FakeClient(raises=RuntimeError("boom"))
    out = GroundedRagAssistant(client=client).answer_question("damaged goods")
    assert out["answer"] == UNAVAILABLE_ANSWER
    assert out["grounded"] is False and out["citations"] == []
    assert out["error"] == "llm_unavailable"


def test_missing_api_key_degrades_gracefully(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    out = GroundedRagAssistant().answer_question("damaged goods")
    assert out["error"] == "llm_unavailable"


def test_model_is_configurable_via_env(monkeypatch):
    monkeypatch.setenv("RAG_MODEL", "custom-model")
    assert GroundedRagAssistant().model == "custom-model"
