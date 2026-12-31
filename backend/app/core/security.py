"""Deterministic cryptographic security utilities for TABZERO X.

- Password hashing: PBKDF2-HMAC-SHA256 with 310,000 iterations (OWASP baseline) and 16-byte random salt.
- Access tokens: HS256 JWT with explicit expiry, issuer, and token type.
- API keys: `tzx_live_` prefixed random tokens stored strictly as SHA-256 hashes.
- Integration secrets: Fernet authenticated symmetric encryption (AES-128-CBC + HMAC-SHA256).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import jwt
from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings

PBKDF2_ITERATIONS = 310_000
JWT_ALGORITHM = "HS256"
JWT_ISSUER = "tabzero-x"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
    )
    salt_b64 = base64.urlsafe_b64encode(salt).decode("ascii")
    digest_b64 = base64.urlsafe_b64encode(digest).decode("ascii")
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt_b64}${digest_b64}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt_b64, digest_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = base64.urlsafe_b64decode(salt_b64.encode("ascii"))
        expected = base64.urlsafe_b64decode(digest_b64.encode("ascii"))
        candidate = hashlib.pbkdf2_hmac(
            "sha256",
            plain_password.encode("utf-8"),
            salt,
            iterations,
        )
        return hmac.compare_digest(candidate, expected)
    except Exception:
        return False


def create_access_token(
    subject: str,
    extra_claims: Optional[Dict[str, Any]] = None,
    expires_minutes: Optional[int] = None,
) -> str:
    settings = get_settings()
    now = utcnow()
    expire = now + timedelta(
        minutes=expires_minutes if expires_minutes is not None else settings.access_token_expire_minutes
    )
    payload: Dict[str, Any] = {
        "sub": subject,
        "iss": JWT_ISSUER,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "typ": "access",
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, settings.secret_key, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[JWT_ALGORITHM],
            issuer=JWT_ISSUER,
        )
        if payload.get("typ") != "access" or not payload.get("sub"):
            return None
        return payload
    except jwt.PyJWTError:
        return None


def generate_api_key() -> tuple[str, str, str]:
    """Return (plaintext_key, prefix, sha256_hash)."""
    raw = secrets.token_urlsafe(32)
    plaintext = f"tzx_live_{raw}"
    prefix = plaintext[:16]
    key_hash = hash_token(plaintext)
    return plaintext, prefix, key_hash


def generate_invite_token() -> tuple[str, str]:
    """Return (plaintext_token, sha256_hash)."""
    token = secrets.token_urlsafe(24)
    return token, hash_token(token)


def hash_token(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _get_fernet() -> Fernet:
    settings = get_settings()
    configured = settings.credentials_encryption_key.strip()
    if configured:
        return Fernet(configured.encode("utf-8"))
    derived = hashlib.sha256(f"{settings.secret_key}:credentials".encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(derived))


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken:
        return ""


def sign_webhook_payload(secret: str, payload_bytes: bytes) -> str:
    mac = hmac.new(secret.encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()
    return f"sha256={mac}"
