#!/usr/bin/env python3
"""Validate production settings without printing secrets."""

from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

ENV_REFERENCE = re.compile(r"\$\{([A-Z][A-Z0-9_]*)\}")
HOSTNAME = re.compile(
    r"(?=^.{4,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"
)
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
URL_SAFE_SECRET = re.compile(r"^[A-Za-z0-9_-]+$")
PLACEHOLDERS = ("replace", "change-me", "example.com", "your-", "seu-", "replaceme")


def load_env(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for number, raw_line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            raise ValueError(f"linha {number} não está no formato NOME=valor")
        key, value = line.split("=", 1)
        key = key.strip()
        if not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
            raise ValueError(f"nome de variável inválido na linha {number}")
        values[key] = value.strip().strip("\"'")

    for _ in range(5):
        changed = False
        for key, value in values.items():
            expanded = ENV_REFERENCE.sub(lambda match: values.get(match.group(1), match.group(0)), value)
            if expanded != value:
                values[key] = expanded
                changed = True
        if not changed:
            break
    return values


def main() -> int:
    path = Path(sys.argv[1] if len(sys.argv) > 1 else ".env.production")
    if not path.is_file():
        print(f"ERRO: arquivo não encontrado: {path}")
        return 1

    try:
        env = load_env(path)
    except (OSError, UnicodeError, ValueError) as exc:
        print(f"ERRO: não foi possível ler a configuração: {exc}")
        return 1

    errors: list[str] = []
    warnings: list[str] = []
    required = [
        "APP_DOMAIN",
        "ACME_EMAIL",
        "POSTGRES_DB",
        "POSTGRES_USER",
        "POSTGRES_PASSWORD",
        "DATABASE_URL",
        "FRONTEND_URL",
        "VITE_SUPPORT_EMAIL",
        "IP_HASH_SECRET",
    ]
    for key in required:
        if not env.get(key):
            errors.append(f"{key} é obrigatório")

    for key, value in env.items():
        lowered = value.lower()
        if key in required and any(marker in lowered for marker in PLACEHOLDERS):
            errors.append(f"{key} ainda contém um valor de exemplo")
        if ENV_REFERENCE.search(value):
            errors.append(f"{key} contém referência de variável não resolvida")

    domain = env.get("APP_DOMAIN", "").lower()
    if domain and not HOSTNAME.fullmatch(domain):
        errors.append("APP_DOMAIN deve conter somente um hostname público, sem https:// ou caminho")
    for key in ("ACME_EMAIL", "VITE_SUPPORT_EMAIL"):
        if env.get(key) and not EMAIL.fullmatch(env[key]):
            errors.append(f"{key} não parece ser um e-mail válido")

    secret = env.get("POSTGRES_PASSWORD", "")
    if secret and (len(secret) < 32 or not URL_SAFE_SECRET.fullmatch(secret)):
        errors.append("POSTGRES_PASSWORD deve ter ao menos 32 caracteres URL-safe (A-Z, a-z, 0-9, _ ou -)")

    database_url = env.get("DATABASE_URL", "")
    if database_url:
        try:
            parsed = urlsplit(database_url)
            if parsed.scheme != "postgresql+psycopg" or parsed.hostname != "db":
                errors.append("DATABASE_URL deve usar postgresql+psycopg e o host interno db")
            if parsed.username != env.get("POSTGRES_USER"):
                errors.append("usuário de DATABASE_URL não corresponde a POSTGRES_USER")
            if unquote(parsed.password or "") != secret:
                errors.append("senha de DATABASE_URL não corresponde a POSTGRES_PASSWORD")
            if parsed.path.lstrip("/") != env.get("POSTGRES_DB"):
                errors.append("banco de DATABASE_URL não corresponde a POSTGRES_DB")
        except ValueError:
            errors.append("DATABASE_URL está malformada")

    expected_frontend = f"https://{domain}" if domain else ""
    if env.get("FRONTEND_URL", "").rstrip("/") != expected_frontend:
        errors.append("FRONTEND_URL deve ser https://APP_DOMAIN")

    expected_flags = {
        "ENVIRONMENT": "production",
        "AUTO_CREATE_SCHEMA": "false",
        "ENABLE_API_DOCS": "false",
        "TRUST_PROXY_HEADERS": "true",
    }
    for key, expected in expected_flags.items():
        if env.get(key, "").lower() != expected:
            errors.append(f"{key} deve ser {expected}")

    numeric_limits = {
        "MAX_FILE_SIZE_MB": (1, 100),
        "MAX_DURATION_MINUTES": (1, 30),
        "TRANSCRIPTION_RETENTION_HOURS": (1, 24),
        "MAX_UPLOADS_PER_HOUR": (1, 10),
        "MAX_CONCURRENT_JOBS_PER_IP": (1, 1),
    }
    for key, (minimum, maximum) in numeric_limits.items():
        try:
            value = int(env.get(key, ""))
            if not minimum <= value <= maximum:
                raise ValueError
        except ValueError:
            errors.append(f"{key} deve ser um inteiro entre {minimum} e {maximum}")

    client = env.get("VITE_ADSENSE_CLIENT", "")
    slots = [env.get("VITE_ADSENSE_HOME_SLOT", ""), env.get("VITE_ADSENSE_FOOTER_SLOT", "")]
    if client or any(slots):
        if not re.fullmatch(r"ca-pub-\d+", client):
            errors.append("VITE_ADSENSE_CLIENT deve seguir o formato ca-pub-123...")
        if not any(re.fullmatch(r"\d+", slot) for slot in slots):
            errors.append("configure ao menos um slot numérico do AdSense")
    else:
        warnings.append("AdSense desativado; configure client/slot somente após obter IDs reais e uma CMP")
    if not env.get("GEMINI_API_KEY"):
        warnings.append("Gemini desativado; a transcrição local continuará funcionando")

    if errors:
        print("Configuração de produção inválida:")
        for error in errors:
            print(f"- {error}")
        return 1

    print(f"Configuração válida para {domain}.")
    for warning in warnings:
        print(f"AVISO: {warning}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
