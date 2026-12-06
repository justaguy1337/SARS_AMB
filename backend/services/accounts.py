import hashlib
import os
import secrets
import sqlite3
import time
from contextlib import closing, contextmanager
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import Cookie, Depends, HTTPException


SESSION_COOKIE = "sars_session"
SESSION_SECONDS = 12 * 60 * 60
DEFAULT_DB = Path(__file__).resolve().parents[1] / "data" / "accounts.sqlite3"


@lru_cache(maxsize=8)
def initialize(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS accounts (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('admin', 'dispatcher', 'driver')),
                ambulance_id TEXT UNIQUE
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);
        """)


@contextmanager
def database():
    path = Path(os.environ.get("SARS_ACCOUNTS_DB") or DEFAULT_DB).resolve()
    initialize(path)
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.row_factory = sqlite3.Row
        yield conn


def password_hash(password, salt=None):
    salt = salt if salt is not None else secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**15, r=8, p=3, maxmem=64 * 1024**2)
    return f"{salt.hex()}:{digest.hex()}"


def verifies_password(password, stored):
    # Use the same password derivation for unknown addresses to avoid a timing signal.
    salt = bytes.fromhex(stored.split(":", 1)[0]) if stored else bytes(16)
    computed = password_hash(password, salt)
    return secrets.compare_digest(computed, stored or "")


def public_account(row):
    return {field: row[field] for field in ("id", "name", "email", "role", "ambulance_id")}


def token_hash(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def issue_session(conn, account_id, old_token=None):
    token = secrets.token_urlsafe(32)
    current_time = int(time.time())
    conn.execute("DELETE FROM sessions WHERE expires_at <= ?", (current_time,))
    if old_token:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(old_token),))
    conn.execute("INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)",
                 (token_hash(token), account_id, current_time + SESSION_SECONDS))
    return token


def current_account(token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None):
    if token and len(token) == 43:
        with database() as conn:
            row = conn.execute("""
                SELECT accounts.* FROM accounts JOIN sessions ON accounts.id = sessions.account_id
                WHERE sessions.token_hash = ? AND sessions.expires_at > ?
            """, (token_hash(token), int(time.time()))).fetchone()
        if row:
            return public_account(row)
    raise HTTPException(status_code=401, detail="Sign in to continue")


def require_operator(account=Depends(current_account)):
    if account["role"] not in {"admin", "dispatcher"}:
        raise HTTPException(status_code=403, detail="This action requires a dispatcher or admin account")
    return account
