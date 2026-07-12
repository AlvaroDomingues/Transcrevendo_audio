import json
from typing import Any


def _timestamp(seconds: float, separator: str) -> str:
    milliseconds = max(0, round(seconds * 1000))
    hours, remainder = divmod(milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    secs, millis = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{secs:02}{separator}{millis:03}"


def to_srt(segments: list[dict[str, Any]]) -> str:
    blocks = []
    for index, segment in enumerate(segments, 1):
        start = _timestamp(float(segment["start"]), ",")
        end = _timestamp(float(segment["end"]), ",")
        blocks.append(f"{index}\n{start} --> {end}\n" f"{str(segment['text']).strip()}")
    return "\n\n".join(blocks) + ("\n" if blocks else "")


def to_vtt(segments: list[dict[str, Any]]) -> str:
    blocks = ["WEBVTT"]
    for segment in segments:
        blocks.append(
            f"{_timestamp(float(segment['start']), '.')} --> {_timestamp(float(segment['end']), '.')}\n"
            f"{str(segment['text']).strip()}"
        )
    return "\n\n".join(blocks) + "\n"


def to_json(result: dict[str, Any]) -> str:
    return json.dumps(result, ensure_ascii=False, indent=2)
