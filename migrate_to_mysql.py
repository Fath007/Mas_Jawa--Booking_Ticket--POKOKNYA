"""Pindahkan data cinetix.db (SQLite) ke MySQL. Aman dijalankan berulang."""
import os
import sqlite3
import sys
from pathlib import Path

import pymysql

from database import connect, friendly_error, init_schema

SOURCE = Path(__file__).resolve().parent / "cinetix.db"

# tabel: (kunci utama, kolom penanda bahwa baris dengan kunci sama memang data yang sama)
TABLES = {
    "users": (("id",), ("email",)),
    "movies": (("id",), ("title",)),
    "showtimes": (("id",), ("movie_id",)),
    "bookings": (("id",), ("code",)),
    "booked_seats": (("showtime_id", "seat"), ("booking_id",)),
}


def migrate(source, target):
    summary = []
    with target.cursor() as cur:
        for table, (keys, identity) in TABLES.items():
            data = source.execute(f"SELECT * FROM {table}").fetchall()
            added = skipped = 0
            where = " AND ".join(f"`{k}`=%s" for k in keys)
            for row in data:
                cur.execute(f"SELECT * FROM {table} WHERE {where}", [row[k] for k in keys])
                old = cur.fetchone()
                if old:
                    if any(old[k] != row[k] for k in identity):
                        raise ValueError(f"Tabel {table}, {[row[k] for k in keys]}: MySQL sudah berisi data LAIN.")
                    skipped += 1
                    continue
                columns = row.keys()
                # INSERT biasa (bukan IGNORE) supaya data yang bermasalah tidak hilang diam-diam
                cur.execute(f"INSERT INTO {table} ({','.join(f'`{c}`' for c in columns)}) "
                            f"VALUES ({','.join(['%s'] * len(columns))})", [row[c] for c in columns])
                added += 1
            cur.execute(f"SELECT COUNT(*) AS n FROM {table}")
            summary.append((table, len(data), added, skipped, cur.fetchone()["n"]))
    return summary


def main():
    if not os.path.exists(SOURCE):
        sys.exit(f"File sumber tidak ditemukan: {SOURCE}")
    source = sqlite3.connect(SOURCE.as_uri() + "?mode=ro", uri=True)  # hanya baca
    source.row_factory = sqlite3.Row
    try:
        init_schema()
        target = connect(autocommit=False)
    except pymysql.err.OperationalError as e:
        sys.exit(friendly_error(e))
    try:
        summary = migrate(source, target)
        target.commit()
    except (ValueError, pymysql.MySQLError) as e:
        target.rollback()
        sys.exit(f"Migrasi dibatalkan, tidak ada data yang ditulis.\n{e}\n"
                 "Jika database MySQL masih kosong/percobaan: DROP DATABASE cinetix; lalu ulangi.")
    finally:
        target.close()
        source.close()
    print(f"{'tabel':<14}{'SQLite':>8}{'ditambah':>10}{'dilewati':>10}{'MySQL':>8}")
    for table, total, added, skipped, now in summary:
        print(f"{table:<14}{total:>8}{added:>10}{skipped:>10}{now:>8}")


if __name__ == "__main__":
    main()
