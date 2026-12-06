import argparse
from pathlib import Path

from dotenv import load_dotenv

from services.postgres import transaction


def migrate():
    migrations = Path(__file__).resolve().parent / "migrations"
    with transaction() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(1701722001)")
        cursor.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())")
        cursor.execute("SELECT version FROM schema_migrations")
        versions = {row["version"] for row in cursor.fetchall()}
        for path in sorted(migrations.glob("*.sql")):
            if path.name not in versions:
                cursor.execute(path.read_text(encoding="utf-8"))
                cursor.execute("INSERT INTO schema_migrations (version) VALUES (%s)", (path.name,))


def main():
    parser = argparse.ArgumentParser(description="Apply SARS PostgreSQL migrations.")
    parser.add_argument("--seed-demo", action="store_true", help="Add the demo fleet and historical incidents.")
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().with_name(".env"))
    migrate()
    if args.seed_demo:
        from services.demo_seed import seed_demo

        with transaction() as cursor:
            seed_demo(cursor)
    print("SARS migrations applied.")


if __name__ == "__main__":
    main()
