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
        return SimpleNamespace(content=[SimpleNamespace(type="tool_use", name="submit_answer", id="tu_1", input=self._tool_input)])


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


# ----------------------------- live-data (MCP) tool loop -----------------------------

def tool_use(name, input, id="tu"):
    return SimpleNamespace(type="tool_use", name=name, id=id, input=input)


class ScriptedClient:
    """Returns pre-baked responses in order, recording each request."""

    def __init__(self, *responses):
        self.responses = list(responses)
        self.calls = []
        self.messages = SimpleNamespace(create=self._create)

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(content=self.responses.pop(0))


class FakeToolbox:
    def __init__(self, fail=False):
        self.calls = []
        self.fail = fail

    def list_tools(self):
        return [{"name": "get_low_stock_products", "description": "low stock", "input_schema": {"type": "object", "properties": {}}}]

    def call(self, name, arguments):
        self.calls.append((name, arguments))
        if self.fail:
            raise RuntimeError("backend down")
        return '{"count": 1, "products": [{"name": "Nicotex 4mg", "stock": 3}]}'


def test_live_tool_is_called_then_answer_cites_live_data():
    toolbox = FakeToolbox()
    client = ScriptedClient(
        [tool_use("get_low_stock_products", {"limit": 5})],
        [tool_use("submit_answer", {"answer": "Nicotex 4mg is low (3).", "grounded": True, "cited_chunk_ids": [], "used_live_tools": ["get_low_stock_products"]})],
    )
    seen_tokens = []
    a = GroundedRagAssistant(client=client, toolbox_factory=lambda tok: (seen_tokens.append(tok) or toolbox))
    out = a.answer_question("what is low on stock?", role="owner", mcp_token="tok123")
    assert seen_tokens == ["tok123"]
    assert toolbox.calls == [("get_low_stock_products", {"limit": 5})]
    assert out["grounded"] is True
    assert {"source": "Live workspace data", "section": "get_low_stock_products"} in out["citations"]
    assert out["live_tools_used"] == ["get_low_stock_products"]
    # the tool result was fed back to the model as a tool_result
    last_msg = client.calls[1]["messages"][-1]
    assert last_msg["content"][0]["type"] == "tool_result" and "Nicotex" in last_msg["content"][0]["content"]


def test_live_citation_not_granted_for_tool_that_never_ran():
    client = ScriptedClient([tool_use("submit_answer", {"answer": "made up", "grounded": True, "cited_chunk_ids": [], "used_live_tools": ["get_pending_dues"]})])
    a = GroundedRagAssistant(client=client, toolbox_factory=lambda tok: FakeToolbox())
    out = a.answer_question("dues?", mcp_token="t")
    assert out["grounded"] is False and out["citations"] == []


def test_tool_failure_is_reported_to_model_as_error_not_raised():
    client = ScriptedClient(
        [tool_use("get_low_stock_products", {})],
        [tool_use("submit_answer", {"answer": "I could not fetch live data.", "grounded": False, "cited_chunk_ids": [], "used_live_tools": []})],
    )
    out = GroundedRagAssistant(client=client, toolbox_factory=lambda tok: FakeToolbox(fail=True)).answer_question("low stock?", mcp_token="t")
    assert client.calls[1]["messages"][-1]["content"][0]["is_error"] is True
    assert out["live_tools_used"] == [] and out["grounded"] is False


def test_tool_loop_is_bounded_and_forces_final_answer():
    always_tool = [[tool_use("get_low_stock_products", {})] for _ in range(4)]
    client = ScriptedClient(*always_tool, [tool_use("submit_answer", {"answer": "done", "grounded": False, "cited_chunk_ids": [], "used_live_tools": []})])
    GroundedRagAssistant(client=client, toolbox_factory=lambda tok: FakeToolbox()).answer_question("loop", mcp_token="t")
    assert len(client.calls) == 5
    assert client.calls[-1]["tool_choice"] == {"type": "tool", "name": "submit_answer"}


def test_no_token_means_no_toolbox_and_no_live_tools():
    built = []
    client = FakeClient({"answer": "x", "grounded": True, "cited_chunk_ids": [0]})
    GroundedRagAssistant(client=client, toolbox_factory=lambda tok: built.append(tok)).answer_question("damaged goods")
    assert built == []
    assert [t["name"] for t in client.calls[0]["tools"]] == ["submit_answer"]


def test_default_toolbox_needs_configured_url(monkeypatch):
    monkeypatch.delenv("BACKEND_MCP_URL", raising=False)
    assert GroundedRagAssistant._default_toolbox("tok") is None
    monkeypatch.setenv("BACKEND_MCP_URL", "http://backend:5000/mcp")
    assert GroundedRagAssistant._default_toolbox("tok").url == "http://backend:5000/mcp"
