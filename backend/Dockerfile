# Estágio builder: dependências em venv isolado
FROM python:3.11-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

# Todas as dependências têm wheels prontas: o builder não precisa de ffmpeg, curl nem compiladores.
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

WORKDIR /app
COPY requirements.txt .
# pip e setuptools não são usados em execução: removê-los evita duplicar os da imagem base.
RUN pip install -r requirements.txt && pip uninstall -y pip setuptools

# Estágio final: venv, código, ffmpeg (processamento) e curl (healthcheck do compose)
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/opt/venv/bin:$PATH"

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl && rm -rf /var/lib/apt/lists/*

COPY --from=builder /opt/venv /opt/venv

WORKDIR /app
COPY alembic.ini .
COPY alembic ./alembic
COPY app ./app

RUN useradd --create-home appuser \
    && mkdir -p /data/uploads /home/appuser/.cache/huggingface \
    && chown -R appuser:appuser /app /data/uploads /home/appuser/.cache

USER appuser

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
