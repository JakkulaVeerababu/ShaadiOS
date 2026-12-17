import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from shaadios import storage  # noqa: E402
from shaadios.model import EventFile, state_from_file  # noqa: E402

EXAMPLE = ROOT / "examples" / "wedding-400.json"


@pytest.fixture
def event_file() -> dict:
    return json.loads(EXAMPLE.read_text(encoding="utf-8"))


@pytest.fixture
def state(event_file):
    return state_from_file(EventFile.model_validate(event_file))


@pytest.fixture
def confirmed_state(state, event_file):
    s = state.model_copy(deep=True)
    s.confirmedIds += event_file["lateGuestIds"]
    return s


@pytest.fixture
def store():
    s = storage.MemoryStore()
    storage.set_store(s)
    yield s
    storage.set_store(None)
