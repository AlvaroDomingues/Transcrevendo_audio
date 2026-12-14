import json
from typing import Any
from unittest.mock import MagicMock

import httpx
import pytest

from app.core.config import settings
from app.providers import gemini as gemini_module
from app.providers.gemini import (
    MAX_LIST_ITEMS,
    MAX_TITLE_CHARS,
    REVIEW_BLOCK_CHARS,
    GeminiProvider,
    GeminiUnavailableError,
    split_blocks,
)

# Tipos aceitos pelo campo responseSchema da API do Gemini (um único tipo por campo).
_SCHEMA_TYPES = {"OBJECT", "STRING", "ARRAY", "NUMBER", "INTEGER", "BOOLEAN"}


@pytest.fixture(autouse=True)
def _gemini_key_and_no_sleep(monkeypatch):
    settings.gemini_api_key = "test-key"
    monkeypatch.setattr(gemini_module.time, "sleep", lambda _: None)
    yield
    settings.gemini_api_key = ""


def assert_valid_schema(schema: dict[str, Any]) -> None:
    """Falha se o schema usar algo que a API rejeita, como "type": ["string", "null"]."""
    assert isinstance(schema["type"], str) and schema["type"] in _SCHEMA_TYPES, schema
    for prop in schema.get("properties", {}).values():
        assert_valid_schema(prop)
    if "items" in schema:
        assert_valid_schema(schema["items"])
    for required in schema.get("required", []):
        assert required in schema["properties"]


def fake_response(status_code: int, body: dict[str, Any] | str, finish: str = "STOP") -> MagicMock:
    response = MagicMock()
    response.status_code = status_code
    text = body if isinstance(body, str) else json.dumps(body)
    response.text = text

    def raise_for_status():
        if status_code >= 400:
            raise httpx.HTTPStatusError("erro", request=MagicMock(), response=response)

    response.raise_for_status = raise_for_status
    response.json.return_value = {
        "candidates": [{"finishReason": finish, "content": {"parts": [{"text": text}]}}]
    }
    return response


class Recorder:
    """Substitui httpx.post, valida o payload e devolve respostas conforme o schema pedido."""

    def __init__(self, review: dict | None = None, insights: dict | None = None):
        self.calls: list[dict[str, Any]] = []
        self.review = review or {"reviewed_text": "revisado"}
        self.insights = insights or {
            "summary": "resumo",
            "title": "título",
            "topics": ["a"],
            "tasks": [],
            "decisions": [],
        }

    def __call__(self, url, **kwargs):
        payload = kwargs["json"]
        config = payload["generationConfig"]
        assert config["responseMimeType"] == "application/json"
        assert_valid_schema(config["responseSchema"])
        self.calls.append(payload)
        if "reviewed_text" in config["responseSchema"]["properties"]:
            return fake_response(200, self.review)
        return fake_response(200, self.insights)

    def prompts(self) -> list[str]:
        return [call["contents"][0]["parts"][0]["text"] for call in self.calls]

    def schemas(self) -> list[dict[str, Any]]:
        return [call["generationConfig"]["responseSchema"] for call in self.calls]


def worker_like_segments(count: int, chars: int) -> list[dict[str, Any]]:
    return [{"start": i, "end": i + 1, "text": f"s{i:03d} " + "x" * (chars - 5)} for i in range(count)]


def test_split_blocks_uses_segments_and_never_cuts_one():
    segments = worker_like_segments(40, 1000)  # ~40.000 caracteres; cabem 7 por bloco
    blocks = split_blocks(segments)
    assert len(blocks) == 6
    assert all(len(block) <= REVIEW_BLOCK_CHARS for block in blocks)
    joined = " ".join(blocks)
    assert joined == " ".join(segment["text"] for segment in segments)  # ordem e conteúdo preservados


def test_split_blocks_keeps_oversized_segment_whole():
    blocks = split_blocks([{"text": "a" * 9000}, {"text": "b"}])
    assert blocks == ["a" * 9000, "b"]


def test_review_is_split_like_the_worker_builds_text(monkeypatch):
    """O raw_text real é segmentos unidos por espaço (sem \\n\\n): ainda assim deve dividir."""
    recorder = Recorder()
    monkeypatch.setattr("app.providers.gemini.httpx.post", recorder)
    segments = worker_like_segments(30, 1000)
    raw_text = " ".join(segment["text"] for segment in segments)
    assert "\n\n" not in raw_text

    result = GeminiProvider().enhance(raw_text, ["review", "summary"], segments=segments)

    review_calls = [s for s in recorder.schemas() if "reviewed_text" in s["properties"]]
    insight_calls = [s for s in recorder.schemas() if "reviewed_text" not in s["properties"]]
    assert len(review_calls) == 5  # 30 segmentos de 1.000 caracteres, 7 por bloco
    assert len(insight_calls) == 1
    assert result["reviewed_text"] == "\n\n".join(["revisado"] * 5)


def test_review_without_segments_still_splits_plain_text(monkeypatch):
    recorder = Recorder()
    monkeypatch.setattr("app.providers.gemini.httpx.post", recorder)
    raw_text = " ".join(["palavra"] * 4000)  # ~32.000 caracteres sem segmentos
    GeminiProvider().enhance(raw_text, ["review"])
    assert len(recorder.calls) == 4


def test_each_call_has_its_own_schema_and_instructions(monkeypatch):
    recorder = Recorder()
    monkeypatch.setattr("app.providers.gemini.httpx.post", recorder)
    GeminiProvider().enhance("texto curto", ["review", "title", "topics"], segments=[{"text": "texto curto"}])

    review_schema, insights_schema = recorder.schemas()
    assert list(review_schema["properties"]) == ["reviewed_text"]
    assert set(insights_schema["properties"]) == {"title", "topics"}
    assert set(insights_schema["required"]) == {"title", "topics"}
    review_prompt, insights_prompt = recorder.prompts()
    assert "reviewed_text" in review_prompt
    assert "title:" in insights_prompt and "topics:" in insights_prompt
    assert "summary:" not in insights_prompt


def test_summary_only_does_not_call_review(monkeypatch):
    recorder = Recorder()
    monkeypatch.setattr("app.providers.gemini.httpx.post", recorder)
    result = GeminiProvider().enhance("texto qualquer", ["summary"])
    assert len(recorder.calls) == 1
    assert result["summary"] == "resumo"
    assert result["reviewed_text"] is None
    assert result["topics"] is None  # campo não pedido continua vazio


def test_oversized_fields_are_truncated_not_rejected(monkeypatch):
    recorder = Recorder(
        insights={
            "summary": "r" * 5000,
            "title": "t" * 500,
            "topics": [f"tópico {i}" for i in range(30)],
            "tasks": ["x" * 1000, 42, "  "],
            "decisions": "não é lista",
        }
    )
    monkeypatch.setattr("app.providers.gemini.httpx.post", recorder)
    result = GeminiProvider().enhance("texto", ["summary", "title", "topics", "tasks", "decisions"])
    assert len(result["title"]) == MAX_TITLE_CHARS
    assert len(result["summary"]) == 2000
    assert len(result["topics"]) == MAX_LIST_ITEMS
    assert result["tasks"] == ["x" * 300]
    assert result["decisions"] == []


def test_invalid_json_marks_unavailable(monkeypatch):
    monkeypatch.setattr(
        "app.providers.gemini.httpx.post", lambda *a, **k: fake_response(200, "isto não é json")
    )
    with pytest.raises(GeminiUnavailableError):
        GeminiProvider().enhance("texto qualquer", ["review"])


def test_truncated_response_marks_unavailable(monkeypatch):
    monkeypatch.setattr(
        "app.providers.gemini.httpx.post",
        lambda *a, **k: fake_response(200, {"reviewed_text": "corta"}, finish="MAX_TOKENS"),
    )
    with pytest.raises(GeminiUnavailableError, match="incompleta"):
        GeminiProvider().enhance("texto qualquer", ["review"])


def test_retries_on_429_then_succeeds(monkeypatch):
    attempts = {"n": 0}

    def fake_post(url, **kwargs):
        attempts["n"] += 1
        if attempts["n"] == 1:
            return fake_response(429, {"error": {"message": "rate limited"}})
        return fake_response(200, {"reviewed_text": "ok"})

    monkeypatch.setattr("app.providers.gemini.httpx.post", fake_post)
    result = GeminiProvider().enhance("texto qualquer", ["review"])
    assert attempts["n"] == 2
    assert result["reviewed_text"] == "ok"


def test_400_is_not_retried(monkeypatch):
    attempts = {"n": 0}

    def fake_post(url, **kwargs):
        attempts["n"] += 1
        return fake_response(400, {"error": {"message": "bad request"}})

    monkeypatch.setattr("app.providers.gemini.httpx.post", fake_post)
    with pytest.raises(GeminiUnavailableError):
        GeminiProvider().enhance("texto qualquer", ["review"])
    assert attempts["n"] == 1
