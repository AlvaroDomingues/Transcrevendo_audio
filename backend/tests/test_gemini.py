from unittest.mock import MagicMock

import httpx
import pytest

from app.core.config import settings
from app.providers.gemini import GeminiProvider, GeminiUnavailableError


@pytest.fixture(autouse=True)
def _set_gemini_key():
    settings.gemini_api_key = "test-key"
    yield
    settings.gemini_api_key = ""


def _fake_post(status_code: int, json_text: str):
    response = MagicMock()
    response.status_code = status_code
    response.text = json_text

    def raise_for_status():
        if status_code >= 400:
            raise httpx.HTTPStatusError("erro", request=MagicMock(), response=response)

    response.raise_for_status = raise_for_status
    response.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": json_text}]}}]
    }
    return response


def test_provider_review_in_blocks_calls_post_n_times(monkeypatch):
    """(a) texto de 30.000 chars → 4 chamadas de revisão + 1 de insights (5 no total)."""
    calls = []

    def fake_post(url, **kwargs):
        calls.append(kwargs["json"]["contents"][0]["parts"][0]["text"])
        return _fake_post(200, '{"reviewed_text": "revisado", "summary": null}')

    monkeypatch.setattr("app.providers.gemini.httpx.post", fake_post)

    provider = GeminiProvider()
    paragraph = "a" * 2000  # exatamente 2.000 chars
    transcript = "\n\n".join([paragraph] * 12)  # 12 parágrafos → 4 blocos de 3
    result = provider.enhance(transcript, ["review", "summary"])

    assert len(calls) == 5, f"esperado 5 chamadas totais (4 review + 1 insights), obteve {len(calls)}"
    # 4 blocos de review (texto curto, < 10.000 chars) + 1 chamada de insights (texto completo)
    review_sizes = sorted(len(c) for c in calls if len(c) < 10000)
    assert len(review_sizes) == 4, f"esperado 4 blocos de review, obteve {len(review_sizes)}"
    insight_sizes = [len(c) for c in calls if len(c) >= 10000]
    assert len(insight_sizes) == 1, f"esperado 1 chamada de insights, obteve {len(insight_sizes)}"
    assert result["reviewed_text"] == "revisado\n\nrevisado\n\nrevisado\n\nrevisado"


def test_provider_invalid_json_marks_unavailable(monkeypatch):
    """(b) JSON válido que falha na validação Pydantic → GeminiUnavailableError."""
    # Mais de 15 tópicos viola Insights.topics(max_length=15)
    many_topics = ",".join(f'"topico{i}"' for i in range(20))
    monkeypatch.setattr(
        "app.providers.gemini.httpx.post",
        lambda *a, **k: _fake_post(200, f'{{"reviewed_text": "ok", "topics": [{many_topics}]}}'),
    )
    provider = GeminiProvider()
    with pytest.raises(GeminiUnavailableError, match="Resposta da IA inválida"):
        provider.enhance("texto qualquer", ["review"])


def test_provider_retries_on_429_then_succeeds(monkeypatch):
    """(c) 429 seguido de sucesso → conclui com sucesso."""
    states = {"attempts": 0}

    def fake_post(url, **kwargs):
        states["attempts"] += 1
        if states["attempts"] == 1:
            return _fake_post(429, '{"error": {"message": "rate limited"}}')
        return _fake_post(200, '{"reviewed_text": "ok", "summary": null}')

    monkeypatch.setattr("app.providers.gemini.httpx.post", fake_post)
    provider = GeminiProvider()
    result = provider.enhance("texto qualquer", ["review"])
    assert states["attempts"] == 2
    assert result["reviewed_text"] == "ok"


def test_provider_summary_only_does_not_call_review(monkeypatch):
    """(e) só actions=['summary'] não gera chamada de revisão."""
    calls = []

    def fake_post(url, **kwargs):
        calls.append(kwargs["json"]["contents"][0]["parts"][0]["text"])
        return _fake_post(200, '{"summary": "resumo", "reviewed_text": null}')

    monkeypatch.setattr("app.providers.gemini.httpx.post", fake_post)
    provider = GeminiProvider()
    result = provider.enhance("texto qualquer", ["summary"])

    assert len(calls) == 1
    assert result["summary"] == "resumo"
    assert result["reviewed_text"] is None


def test_provider_4xx_non_429_not_retried(monkeypatch):
    """429 é retryado, 400 não é."""
    states = {"attempts": 0}

    def fake_post(url, **kwargs):
        states["attempts"] += 1
        return _fake_post(400, '{"error": {"message": "bad request"}}')

    monkeypatch.setattr("app.providers.gemini.httpx.post", fake_post)
    provider = GeminiProvider()
    with pytest.raises(GeminiUnavailableError):
        provider.enhance("texto qualquer", ["review"])
    assert states["attempts"] == 1, f"esperado 1 tentativa, obteve {states['attempts']}"
