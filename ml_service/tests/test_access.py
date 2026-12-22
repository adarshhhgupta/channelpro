import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

import main  # noqa: E402


@pytest.mark.parametrize("configured,given,allowed", [("secret", "secret", True), ("secret", "wrong", False), ("secret", "", False), ("", "", False), ("", "x", False)])
def test_only_the_backend_gets_in(monkeypatch, configured, given, allowed):
    monkeypatch.setenv("ASSISTANT_KEY", configured)
    if allowed:
        main.require_backend(given)
    else:
        with pytest.raises(HTTPException) as e:
            main.require_backend(given)
        assert e.value.status_code == 401


def test_every_paid_route_is_locked():
    for r in main.app.routes:
        if "POST" in getattr(r, "methods", set()):
            assert any(d.dependency is main.require_backend for d in r.dependencies), r.path
