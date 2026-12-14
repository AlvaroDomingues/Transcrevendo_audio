import json
from typing import Any


def _timestamp(seconds: float, separator: str) -> str:
    milliseconds = max(0, round(seconds * 1000))
    hours, remainder = divmod(milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    secs, millis = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{secs:02}{separator}{millis:03}"


MAX_LINE_CHARS = 42
MAX_LINES = 2


def _wrap_lines(text: str, width: int = MAX_LINE_CHARS) -> list[str]:
    """Quebra em linhas de até `width` caracteres, sempre em espaços (palavra maior fica inteira)."""
    lines: list[str] = []
    current = ""
    for word in text.split():
        candidate = f"{current} {word}" if current else word
        if current and len(candidate) > width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def caption_blocks(segments: list[dict[str, Any]]) -> list[tuple[float, float, str]]:
    """Divide segmentos longos em blocos de legenda (2 linhas de até 42 caracteres).

    O tempo de cada segmento é repartido proporcionalmente aos caracteres de cada bloco,
    de modo que os blocos são contínuos e cobrem exatamente o intervalo do segmento.
    """
    blocks: list[tuple[float, float, str]] = []
    for segment in segments:
        text = " ".join(str(segment["text"]).split())
        if not text:
            continue
        start, end = float(segment["start"]), float(segment["end"])
        lines = _wrap_lines(text)
        groups = ["\n".join(lines[i : i + MAX_LINES]) for i in range(0, len(lines), MAX_LINES)]
        weights = [len(group.replace("\n", " ")) for group in groups]
        total = sum(weights)
        cursor = start
        for index, (group, weight) in enumerate(zip(groups, weights, strict=True)):
            block_end = end if index == len(groups) - 1 else cursor + (end - start) * weight / total
            blocks.append((cursor, block_end, group))
            cursor = block_end
    return blocks


def to_srt(segments: list[dict[str, Any]]) -> str:
    blocks = [
        f"{index}\n{_timestamp(start, ',')} --> {_timestamp(end, ',')}\n{text}"
        for index, (start, end, text) in enumerate(caption_blocks(segments), 1)
    ]
    return "\n\n".join(blocks) + ("\n" if blocks else "")


def to_vtt(segments: list[dict[str, Any]]) -> str:
    blocks = ["WEBVTT"]
    for start, end, text in caption_blocks(segments):
        blocks.append(f"{_timestamp(start, '.')} --> {_timestamp(end, '.')}\n{text}")
    return "\n\n".join(blocks) + "\n"


def to_json(result: dict[str, Any]) -> str:
    return json.dumps(result, ensure_ascii=False, indent=2)
