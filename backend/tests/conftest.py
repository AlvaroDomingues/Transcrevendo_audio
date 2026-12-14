import os
import tempfile

os.environ["DATABASE_URL"] = "sqlite:///./test-transcreve.db"
os.environ["STORAGE_PATH"] = tempfile.mkdtemp(prefix="transcreve-tests-")
os.environ["REDIS_URL"] = "redis://127.0.0.1:6399/15"
os.environ["WHISPER_PRELOAD"] = "false"

import pytest
from fastapi.testclient import TestClient

from app.core.database import Base, engine
from app.main import app


@pytest.fixture(autouse=True)
def database():
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def wav_bytes() -> bytes:
    import io
    import wave

    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(b"\x00\x00" * 1600)
    return buffer.getvalue()
