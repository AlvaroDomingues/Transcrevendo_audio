import hashlib
import hmac
import secrets


def new_access_token() -> str:
    return secrets.token_urlsafe(32)


def hash_value(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def hash_ip(ip: str, secret: str) -> str:
    """Hash do IP com chave secreta para proteger contra abuso sem expor o IP bruto."""
    return hmac.new(secret.encode("utf-8"), ip.encode("utf-8"), hashlib.sha256).hexdigest()


def token_matches(token: str, expected_hash: str) -> bool:
    return hmac.compare_digest(hash_value(token), expected_hash)


def safe_display_filename(filename: str | None) -> str:
    value = (filename or "arquivo").replace("\\", "/").split("/")[-1]
    cleaned = "".join(char for char in value if char.isprintable() and char not in '<>:"|?*')
    return cleaned[:255] or "arquivo"
