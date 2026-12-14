"""Smoke test para a API de transcrição.

Uso:
    python scripts/smoke_test.py <base_url> <arquivo>

Usa apenas a biblioteca padrão (urllib). Envia um arquivo de áudio, faz polling
do status a cada 2 s até completed/failed (limite de 10 min), baixa TXT e SRT,
confere que não estao vazios, exclui o job e confere que um GET posterior
devolve 404. Imprime OK no sucesso; sai com codigo != 0 e mensagem clara em
qualquer falha.
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BOUNDARY = "----TranscreveSmokeTestBoundary"


def _multipart(fields, files):
    boundary = BOUNDARY.encode()
    parts = []
    for name, value in fields.items():
        parts.append(b"--" + boundary + b"\r\n")
        parts.append(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
        parts.append(str(value).encode())
        parts.append(b"\r\n")
    for name, (filename, data, content_type) in files.items():
        parts.append(b"--" + boundary + b"\r\n")
        parts.append(
            f'Content-Disposition: form-data; name="{name}"; filename="{filename}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n".encode()
        )
        parts.append(data)
        parts.append(b"\r\n")
    parts.append(b"--" + boundary + b"--\r\n")
    return b"".join(parts)


def _request(method, url, data=None, headers=None, timeout=30):
    req = urllib.request.Request(
        url, data=data, method=method, headers=headers or {}
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def main():
    if len(sys.argv) != 3:
        print(
            "uso: python scripts/smoke_test.py <base_url> <arquivo>",
            file=sys.stderr,
        )
        return 2
    base = sys.argv[1].rstrip("/")
    arquivo = Path(sys.argv[2])
    if not arquivo.exists():
        print(f"ERRO: arquivo nao encontrado: {arquivo}", file=sys.stderr)
        return 2

    # 1. POST upload
    data = arquivo.read_bytes()
    body = _multipart(
        {"language": "pt"},
        {"file": (arquivo.name, data, "audio/mpeg")},
    )
    status, resp = _request(
        "POST",
        f"{base}/api/v1/transcriptions",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={BOUNDARY}"},
    )
    if status not in (200, 201, 202):
        print(f"ERRO: upload retornou {status}: {resp!r}", file=sys.stderr)
        return 1
    try:
        payload = json.loads(resp.decode("utf-8"))
    except Exception as exc:  # noqa: BLE001
        print(f"ERRO: resposta do upload nao e JSON: {exc}", file=sys.stderr)
        return 1
    job_id = payload.get("id")
    token = payload.get("access_token") or payload.get("token")
    if not job_id or not token:
        print(f"ERRO: resposta do upload sem id/token: {payload!r}", file=sys.stderr)
        return 1
    print(f"job criado: id={job_id}")

    headers = {"X-Transcription-Token": token}

    # 2. Polling de status (ate 10 min)
    deadline = time.monotonic() + 600
    status_final = None
    while time.monotonic() < deadline:
        status, resp = _request(
            "GET", f"{base}/api/v1/transcriptions/{job_id}", headers=headers
        )
        if status == 404:
            print("ERRO: job nao encontrado durante o polling", file=sys.stderr)
            return 1
        if status != 200:
            print(
                f"ERRO: GET status retornou {status}: {resp!r}", file=sys.stderr
            )
            return 1
        try:
            payload = json.loads(resp.decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            print(f"ERRO: resposta de status nao e JSON: {exc}", file=sys.stderr)
            return 1
        status_final = payload.get("status")
        progresso = payload.get("progress")
        processado = payload.get("processed_seconds")
        processado_txt = f"{processado:.1f}s" if isinstance(processado, (int, float)) else "-"
        print(f"status={status_final} progresso={progresso}% processado={processado_txt}")
        if status_final in ("completed", "failed"):
            break
        time.sleep(2)
    else:
        print(
            "ERRO: limite de 10 min excedido aguardando conclusao",
            file=sys.stderr,
        )
        return 1

    if status_final != "completed":
        print(f"ERRO: job terminou com status {status_final}", file=sys.stderr)
        return 1

    # 3. Download TXT e SRT (nao vazios)
    for ext in ("txt", "srt"):
        status, resp = _request(
            "GET",
            f"{base}/api/v1/transcriptions/{job_id}/download/{ext}",
            headers=headers,
        )
        if status != 200:
            print(
                f"ERRO: download .{ext} retornou {status}: {resp!r}",
                file=sys.stderr,
            )
            return 1
        if not resp.strip():
            print(f"ERRO: download .{ext} vazio", file=sys.stderr)
            return 1
        print(f"download .{ext}: {len(resp)} bytes")

    # 4. Exclusao do job
    status, resp = _request(
        "DELETE", f"{base}/api/v1/transcriptions/{job_id}", headers=headers
    )
    if status not in (200, 202, 204):
        print(f"ERRO: DELETE retornou {status}: {resp!r}", file=sys.stderr)
        return 1
    print("job excluido")

    # 5. Confirma 404 apos exclusao
    status, resp = _request(
        "GET", f"{base}/api/v1/transcriptions/{job_id}", headers=headers
    )
    if status != 404:
        print(
            f"ERRO: GET apos exclusao retornou {status}, esperava 404",
            file=sys.stderr,
        )
        return 1
    print("GET apos exclusao: 404")

    print("OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
