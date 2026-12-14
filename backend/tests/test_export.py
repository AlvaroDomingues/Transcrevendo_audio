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


def test_long_segment_is_split_into_short_continuous_blocks():
    from app.services.export import caption_blocks

    words = "transcrição automática de reunião com vários participantes falando"
    text = (words + " ") * 4
    text = text.strip()[:200]
    assert len(text) == 200
    blocks = caption_blocks([{"start": 10.0, "end": 20.0, "text": text}])

    assert len(blocks) > 1
    for _, _, block in blocks:
        lines = block.split("\n")
        assert len(lines) <= 2
        assert all(len(line) <= 42 for line in lines)
    assert blocks[0][0] == 10.0
    assert blocks[-1][1] == 20.0
    for (_, end, _), (start, _, _) in zip(blocks, blocks[1:], strict=False):
        assert end == start  # contínuos
    assert all(start < end for start, end, _ in blocks)  # crescentes
    assert " ".join(block.replace("\n", " ") for _, _, block in blocks) == text  # nada perdido


def test_long_segment_in_srt_and_vtt():
    segment = [{"start": 0.0, "end": 6.0, "text": "palavra " * 20}]
    srt = to_srt(segment)
    vtt = to_vtt(segment)
    assert srt.count(" --> ") == vtt.count(" --> ") > 1
    assert "\n2\n" in srt
    assert max(len(line) for line in srt.splitlines()) <= 42
