#!/usr/bin/env python3
"""Benchmark de transcrição: mede velocidade (FFmpeg, carga do modelo, transcrição)
e qualidade (WER vs referência) para várias configurações.

Roda o pré-processamento FFmpeg e o provider diretamente (sem API nem Celery),
dentro do container do worker (ambiente de produção: Linux, FFmpeg, int8).

Uso (dentro do container do worker):
    python scripts/benchmark_transcription.py \
        --samples-dir /samples \
        --models small base \
        --beams 5 \
        --language pt \
        --loudnorm on \
        --condition on \
        --output /samples/benchmark-20261211.json
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import tempfile
import time
from pathlib import Path

import jiwer
from faster_whisper import WhisperModel

# Importa a mesma lógica de pré-processamento usada em produção.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services.media import preprocess_audio, probe_media  # noqa: E402

DEFAULT_MODELS = ["small", "base"]
DEFAULT_BEAMS = [5]
DEFAULT_LANGUAGE = "pt"


def normalizar(texto: str) -> str:
    """Normalização simples: minúsculas, sem pontuação, espaços colapsados."""
    texto = (texto or "").lower()
    # mantém letras (incluindo acentuadas), números e espaços; substitui o resto por espaço
    texto = re.sub(r"[^\w\sáâãêîôûçàáéíóúñ]", " ", texto, flags=re.UNICODE)
    texto = re.sub(r"\s+", " ", texto).strip()
    return texto


def wer(reference: str, hypothesis: str) -> float:
    ref = normalizar(reference)
    hyp = normalizar(hypothesis)
    if not ref:
        return 0.0 if not hyp else 1.0
    return jiwer.wer(ref, hyp)


def agora_iso() -> str:
    return dt.datetime.now(dt.UTC).isoformat()


def carregar_modelo(modelo: str, device: str, compute_type: str, cache: dict,
                    cpu_threads: int = 0):
    chave = (modelo, device, compute_type, cpu_threads)
    if chave in cache:
        return cache[chave], None
    t0 = time.perf_counter()
    kwargs: dict = {}
    if cpu_threads and cpu_threads > 0:
        kwargs["cpu_threads"] = cpu_threads
    model = WhisperModel(modelo, device=device, compute_type=compute_type, **kwargs)
    t_carga = time.perf_counter() - t0
    cache[chave] = model
    return model, t_carga


def preprocessar(origem: Path, destino: Path) -> float:
    t0 = time.perf_counter()
    preprocess_audio(origem, destino)
    return time.perf_counter() - t0


def transcrever(model, caminho_audio: Path, idioma: str, beam: int, vad: bool,
                condition: bool, batch_size: int):
    t0 = time.perf_counter()
    if batch_size and batch_size > 1:
        from faster_whisper import BatchedInferencePipeline

        pipeline = BatchedInferencePipeline(model=model)
        segments_iter, info = pipeline.transcribe(
            str(caminho_audio),
            language=idioma or None,
            vad_filter=vad,
            batch_size=batch_size,
            beam_size=beam,
            condition_on_previous_text=condition,
        )
    else:
        segments_iter, info = model.transcribe(
            str(caminho_audio),
            language=idioma or None,
            vad_filter=vad,
            beam_size=beam,
            condition_on_previous_text=condition,
        )
    segments = [
        {"start": round(seg.start, 3), "end": round(seg.end, 3), "text": seg.text.strip()}
        for seg in segments_iter
        if seg.text.strip()
    ]
    texto = " ".join(s["text"] for s in segments)
    t_transcricao = time.perf_counter() - t0
    return texto, info.language, t_transcricao


def main() -> int:
    parser = argparse.ArgumentParser(description="Benchmark de transcrição (faster-whisper direto).")
    parser.add_argument("--samples-dir", default="samples", help="Pasta com os áudios e .txt de referência.")
    parser.add_argument("--models", nargs="+", default=DEFAULT_MODELS, help="Modelos Whisper a testar.")
    parser.add_argument("--beams", nargs="+", type=int, default=DEFAULT_BEAMS, help="beam_size a testar.")
    parser.add_argument(
        "--language",
        default=DEFAULT_LANGUAGE,
        help="Idioma (pt, en... ou vazio para detecção).",
    )
    parser.add_argument(
        "--loudnorm",
        choices=["on", "off"],
        default="on",
        help="Aplicar loudnorm no pré-processamento FFmpeg.",
    )
    parser.add_argument(
        "--condition", choices=["on", "off"], default="on", help="condition_on_previous_text."
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=0,
        help="Tamanho do lote (0 = desligado; > 0 usa BatchedInferencePipeline).",
    )
    parser.add_argument(
        "--cpu-threads",
        type=int,
        default=0,
        help="Número de threads de CPU (0 = padrão da biblioteca).",
    )
    parser.add_argument("--device", default="cpu", help="dispositivo (cpu/cuda).")
    parser.add_argument("--compute-type", default="int8", help="compute_type (int8/float16...).")
    parser.add_argument(
        "--output", default=None, help="Caminho do JSON de saída (default: samples/benchmark-<data>.json)."
    )
    args = parser.parse_args()

    samples_dir = Path(args.samples_dir)
    if not samples_dir.is_dir():
        print(f"ERRO: pasta de amostras não encontrada: {samples_dir}", file=sys.stderr)
        return 2

    extensoes_audio = {
        ".mp3",
        ".wav",
        ".m4a",
        ".aac",
        ".ogg",
        ".flac",
        ".mp4",
        ".mov",
        ".avi",
        ".mkv",
        ".webm",
    }
    amostras = []
    for arquivo in sorted(samples_dir.iterdir()):
        if arquivo.suffix.lower() in extensoes_audio:
            referencia = arquivo.with_suffix(".txt")
            if referencia.exists():
                amostras.append((arquivo, referencia))
            else:
                print(f"AVISO: sem .txt de referência para {arquivo.name}, pulando.", file=sys.stderr)

    if not amostras:
        print("ERRO: nenhuma amostra com .txt de referência encontrada.", file=sys.stderr)
        return 2

    timestamp = dt.datetime.now(dt.UTC).strftime("%Y%m%d-%H%M%S")
    output = Path(args.output) if args.output else samples_dir / f"benchmark-{timestamp}.json"

    modelos_cache: dict = {}
    resultados = []
    tabela = []

    for modelo in args.models:
        for beam in args.beams:
            configuracao = {
                "modelo": modelo,
                "beam": beam,
                "loudnorm": args.loudnorm == "on",
                "condition": args.condition == "on",
                "idioma": args.language or None,
                "device": args.device,
                "compute_type": args.compute_type,
                "batch_size": args.batch_size,
            }
            model, t_carga = carregar_modelo(
                modelo, args.device, args.compute_type, modelos_cache, args.cpu_threads
            )

            for arquivo_audio, arquivo_referencia in amostras:
                referencia_texto = arquivo_referencia.read_text(encoding="utf-8").strip()

                try:
                    info_media = probe_media(arquivo_audio)
                    duracao = info_media.duration
                except Exception as exc:  # noqa: BLE001
                    print(f"ERRO: falha ao medir duração de {arquivo_audio.name}: {exc}", file=sys.stderr)
                    continue

                trabalho = Path(tempfile.mkdtemp(prefix="benchmark-"))
                destino_wav = trabalho / "audio.wav"
                try:
                    t_ffmpeg = preprocessar(arquivo_audio, destino_wav)
                except Exception as exc:  # noqa: BLE001
                    print(f"ERRO: falha no FFmpeg para {arquivo_audio.name}: {exc}", file=sys.stderr)
                    continue

                try:
                    texto_obtido, idioma_detectado, t_transcricao = transcrever(
                        model,
                        destino_wav,
                        args.language,
                        beam,
                        vad=True,
                        condition=(args.condition == "on"),
                        batch_size=args.batch_size,
                    )
                except Exception as exc:  # noqa: BLE001
                    print(
                        f"ERRO: falha na transcrição de {arquivo_audio.name} ({modelo}): {exc}",
                        file=sys.stderr,
                    )
                    continue

                rtf = t_transcricao / duracao if duracao > 0 else None
                valor_wer = wer(referencia_texto, texto_obtido)

                resultado = {
                    "amostra": arquivo_audio.name,
                    "referencia": arquivo_referencia.name,
                    "duracao_audio_s": round(duracao, 4),
                    "configuracao": configuracao,
                    "tempo_ffmpeg_s": round(t_ffmpeg, 4),
                    "tempo_carga_modelo_s": round(t_carga, 4) if t_carga is not None else None,
                    "tempo_transcricao_s": round(t_transcricao, 4),
                    "wer": round(valor_wer, 4),
                    "rtf": round(rtf, 4) if rtf is not None else None,
                    "idioma_detectado": idioma_detectado,
                    "texto_referencia": referencia_texto,
                    "texto_obtido": texto_obtido,
                }
                resultados.append(resultado)
                tabela.append([
                    arquivo_audio.name,
                    modelo,
                    str(beam),
                    "on" if args.loudnorm == "on" else "off",
                    "on" if args.condition == "on" else "off",
                    f"{duracao:.2f}",
                    f"{t_ffmpeg:.2f}",
                    f"{t_carga:.2f}" if t_carga is not None else "—",
                    f"{t_transcricao:.2f}",
                    f"{valor_wer:.4f}",
                    f"{rtf:.4f}" if rtf is not None else "—",
                ])

                print(
                    f"[OK] {arquivo_audio.name} | modelo={modelo} beam={beam} | "
                    f"ffmpeg={t_ffmpeg:.2f}s transcricao={t_transcricao:.2f}s | "
                    f"WER={valor_wer:.4f} RTF={rtf:.4f}"
                )

    relatorio = {
        "data_hora": agora_iso(),
        "samples_dir": str(samples_dir),
        "configuracoes": [
            {
                "modelo": m,
                "beam": b,
                "loudnorm": args.loudnorm == "on",
                "condition": args.condition == "on",
                "idioma": args.language or None,
                "device": args.device,
                "compute_type": args.compute_type,
                "batch_size": args.batch_size,
            }
            for m in args.models
            for b in args.beams
        ],
        "resultados": resultados,
    }
    output.write_text(json.dumps(relatorio, ensure_ascii=False, indent=2), encoding="utf-8")

    cabecalho = [
        "Amostra", "Modelo", "Beam", "Loudnorm", "Condition",
        "Duração(s)", "FFmpeg(s)", "CargaModelo(s)", "Transcrição(s)", "WER", "RTF",
    ]
    linhas = ["| " + " | ".join(cabecalho) + " |", "| " + " | ".join(["---"] * len(cabecalho)) + " |"]
    for linha in tabela:
        linhas.append("| " + " | ".join(linha) + " |")
    print("\nBenchmark — resultados:")
    print("\n".join(linhas))
    print(f"\nRelatório gravado em: {output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
