import os
from contextlib import contextmanager

import psycopg2
from psycopg2.extras import RealDictCursor


def database_url():
    url = os.getenv("SARS_DATABASE_URL")
    if not url:
        raise RuntimeError("Set SARS_DATABASE_URL to the PostgreSQL database for SARS.")
    return url


@contextmanager
def transaction():
    conn = psycopg2.connect(database_url(), connect_timeout=5, cursor_factory=RealDictCursor)
    try:
        with conn, conn.cursor() as cursor:
            yield cursor
    finally:
        conn.close()
