"""Read-only connection to the live DB, from python-backend/.env DATABASE_URL."""
import re
import sys
from pathlib import Path

import psycopg

ENV = Path(__file__).resolve().parents[2] / ".env"  # python-backend/.env


def url() -> str:
    for line in ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith("DATABASE_URL="):
            u = line.split("=", 1)[1].strip().strip('"')
            return re.sub(r"^postgresql\+\w+://", "postgresql://", u)
    sys.exit("no DATABASE_URL")


def connect():
    conn = psycopg.connect(url(), connect_timeout=20)
    conn.execute("SET default_transaction_read_only = on")
    conn.commit()
    return conn


def q(sql, *args):
    with connect() as c:
        cur = c.execute(sql, args or None)
        cols = [d.name for d in cur.description]
        return cols, cur.fetchall()


if __name__ == "__main__":
    cols, rows = q(sys.argv[1])
    print("\t".join(cols))
    for r in rows:
        print("\t".join(str(x) for x in r))
