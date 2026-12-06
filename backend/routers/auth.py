import os
import re
import secrets
import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from routers.ambulances import find_ambulance
from services.accounts import (
    SESSION_COOKIE, SESSION_SECONDS, current_account, database, issue_session,
    password_hash, public_account, require_operator, token_hash, verifies_password,
)


router = APIRouter()


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=128)


class Registration(Credentials):
    name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=10, max_length=128)
    role: Literal["admin", "dispatcher", "driver"]
    setup_code: str = Field(default="", max_length=256)


class DriverAssignment(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    ambulance_id: str = Field(min_length=1, max_length=64)


def set_session_cookie(request, response, token):
    is_secure = request.url.scheme == "https" or os.environ.get("SARS_SECURE_COOKIES") == "1"
    response.set_cookie(SESSION_COOKIE, token, httponly=True, secure=is_secure, samesite="lax",
                        max_age=SESSION_SECONDS, path="/api")


@router.post("/register", status_code=201)
def register(data: Registration, request: Request, response: Response):
    email, name = data.email.strip().lower(), data.name.strip()
    if not name or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(status_code=422, detail="Enter your name and a valid email address")
    if data.role != "driver":
        code = os.environ.get(f"SARS_{data.role.upper()}_SETUP_CODE", "")
        if not code or not secrets.compare_digest(code.encode("utf-8"), data.setup_code.encode("utf-8")):
            raise HTTPException(status_code=403, detail="A valid setup code is required for this role")

    hashed = password_hash(data.password)
    with database() as conn:
        try:
            cursor = conn.execute("INSERT INTO accounts (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
                                  (name, email, hashed, data.role))
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="An account already exists for this email") from error
        row = conn.execute("SELECT * FROM accounts WHERE id = ?", (cursor.lastrowid,)).fetchone()
        token = issue_session(conn, row["id"], request.cookies.get(SESSION_COOKIE))
    set_session_cookie(request, response, token)
    return public_account(row)


@router.post("/login")
def login(data: Credentials, request: Request, response: Response):
    with database() as conn:
        row = conn.execute("SELECT * FROM accounts WHERE email = ?", (data.email.strip().lower(),)).fetchone()
        if not verifies_password(data.password, row["password_hash"] if row else None):
            raise HTTPException(status_code=401, detail="Email or password is incorrect")
        token = issue_session(conn, row["id"], request.cookies.get(SESSION_COOKIE))
    set_session_cookie(request, response, token)
    return public_account(row)


@router.get("/me")
def me(account=Depends(current_account)):
    return account


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        with database() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(token),))
    response.delete_cookie(SESSION_COOKIE, path="/api")


@router.put("/driver-assignment", dependencies=[Depends(require_operator)])
def assign_driver(data: DriverAssignment):
    if not find_ambulance(data.ambulance_id):
        raise HTTPException(status_code=404, detail="Ambulance not found")
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        driver = conn.execute("SELECT id FROM accounts WHERE role = 'driver' AND email = ?",
                              (data.email.strip().lower(),)).fetchone()
        if not driver:
            raise HTTPException(status_code=404, detail="Driver account not found")
        conn.execute("UPDATE accounts SET ambulance_id = NULL WHERE ambulance_id = ? AND id <> ?",
                     (data.ambulance_id, driver["id"]))
        row = conn.execute("UPDATE accounts SET ambulance_id = ? WHERE id = ? RETURNING *",
                           (data.ambulance_id, driver["id"])).fetchone()
    return public_account(row)
