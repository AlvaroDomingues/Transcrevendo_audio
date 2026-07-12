import json

from app.services.export import to_json, to_srt, to_vtt

SEGMENTS = [
    {"start": 0.0, "end": 2.34, "text": "Olá, mundo."},
    {"start": 2.5, "end": 65.01, "text": "Segundo trecho."},
]


def test_srt_format():
    content = to_srt(SEGMENTS)
    assert "1\n00:00:00,000 --> 00:00:02,340\nOlá, mundo." in content
    assert "00:00:02,500 --> 00:01:05,010" in content


def test_vtt_format():
    content = to_vtt(SEGMENTS)
    assert content.startswith("WEBVTT\n\n")
    assert "00:00:00.000 --> 00:00:02.340" in content


def test_json_unicode():
    assert json.loads(to_json({"text": "áudio"}))["text"] == "áudio"
