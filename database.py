"""Konfigurasi dan koneksi MySQL/MariaDB (PyMySQL)."""
import os
import pymysql
from pymysql.constants import FIELD_TYPE
from pymysql.converters import conversions
from pymysql.cursors import DictCursor

# Ganti lewat environment variable (CINETIX_DB_HOST, CINETIX_DB_USER, dst.).
# Jangan menulis password asli di file ini.
DB_CONFIG = {
    "host": os.environ.get("CINETIX_DB_HOST", "127.0.0.1"),
    "port": int(os.environ.get("CINETIX_DB_PORT", "3306")),
    "user": os.environ.get("CINETIX_DB_USER", "root"),
    "password": os.environ.get("CINETIX_DB_PASSWORD", ""),
    "database": os.environ.get("CINETIX_DB_NAME", "cinetix"),
    "charset": "utf8mb4",
}
SCHEMA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sql", "schema.sql")
# Kolom DATE tetap dibaca sebagai teks "YYYY-MM-DD", sama seperti di SQLite
CONVERSIONS = {**conversions, FIELD_TYPE.DATE: str}


def connect(**override):
    options = {**DB_CONFIG, "cursorclass": DictCursor, "conv": CONVERSIONS,
               "autocommit": True, "connect_timeout": 5, **override}
    return pymysql.connect(**options)


def init_schema():
    """Buat database dan tabel bila belum ada (isi tabel diambil dari sql/schema.sql)."""
    name = DB_CONFIG["database"].replace("`", "``")
    server = connect(database=None)
    try:
        with server.cursor() as cur:
            cur.execute(f"CREATE DATABASE IF NOT EXISTS `{name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
            cur.execute(f"USE `{name}`")
            with open(SCHEMA, encoding="utf-8") as f:
                sql = "\n".join(line for line in f if not line.lstrip().startswith("--"))
            for statement in sql.split(";"):
                statement = statement.strip()
                if statement.startswith("CREATE TABLE"):
                    cur.execute(statement)
    finally:
        server.close()


def friendly_error(e):
    return (f"Tidak bisa memakai MySQL di {DB_CONFIG['host']}:{DB_CONFIG['port']}. "
            f"Pastikan server MySQL sudah menyala dan user/password benar. Detail: {e.args}")
