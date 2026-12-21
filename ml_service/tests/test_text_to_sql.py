import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest  # noqa: E402

from text_to_sql import TextToSql  # noqa: E402


class FakeClient:
    def __init__(self, tool_input):
        self.calls = []
        self._input = tool_input
        self.messages = SimpleNamespace(create=self._create)

    def _create(self, **kw):
        self.calls.append(kw)
        return SimpleNamespace(content=[SimpleNamespace(type="tool_use", name="submit_sql", id="t", input=self._input)])


def test_returns_sql_and_sends_schema_but_no_tenant():
    c = FakeClient({"sql": "  select 1 limit 1  "})
    assert TextToSql(client=c).generate("how many?", "tsql.products(id)") == "select 1 limit 1"
    prompt = c.calls[0]["messages"][0]["content"]
    assert "tsql.products(id)" in prompt and "how many?" in prompt
    assert c.calls[0]["tool_choice"]["name"] == "submit_sql"


@pytest.mark.parametrize("bad", [{}, {"sql": ""}, {"sql": 5}])
def test_missing_sql_raises(bad):
    with pytest.raises(ValueError):
        TextToSql(client=FakeClient(bad)).generate("q", "s")


def test_missing_api_key_raises(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with pytest.raises(RuntimeError):
        TextToSql().generate("q", "s")
