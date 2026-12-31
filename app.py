import io, json, os, re, secrets, sys, uuid
import pymysql
import segno
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from functools import wraps
from flask import Flask, g, jsonify, redirect, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash
from database import connect, friendly_error, init_schema

BASE = os.path.dirname(os.path.abspath(__file__))
UPLOADS = os.path.join(BASE, "static", "uploads")
KEY = os.path.join(BASE, ".secret_key")
os.makedirs(UPLOADS, exist_ok=True)
SECRET = os.environ.get("SECRET_KEY")  # di hosting, isi lewat environment variable
if not SECRET:
    if not os.path.exists(KEY):
        open(KEY, "w").write(secrets.token_hex(32))
    SECRET = open(KEY).read()
app = Flask(__name__, template_folder="index")
app.config.update(SECRET_KEY=SECRET, MAX_CONTENT_LENGTH=3 * 1024 * 1024,
                  SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")
DOMAIN_ERROR = "Pendaftaran hanya boleh menggunakan email @cinetix.com. Gunakan email seperti nama@cinetix.com."
METHODS = {"gopay", "ovo", "dana", "bri", "credit"}
SEATS = {r + str(n) for r in "ABCDEFGH" for n in range(1, 11)}

def db():
    if "db" not in g:
        g.db = connect()
    return g.db

@app.teardown_appcontext
def close(_):
    if "db" in g: g.db.close()

def one(q, *a):
    with db().cursor() as cur:
        cur.execute(q, a)
        return cur.fetchone()

def rows(q, *a):
    with db().cursor() as cur:
        cur.execute(q, a)
        return cur.fetchall()

@contextmanager
def transaction():
    """Pengganti `with db():` milik sqlite3: commit bila sukses, rollback bila error."""
    c = db()
    c.begin()
    try:
        with c.cursor() as cur:
            yield cur
        c.commit()
    except BaseException:
        c.rollback()
        raise

def fail(msg, code=400): return jsonify(error=msg), code

def current():
    return one("SELECT * FROM users WHERE id=%s", session.get("uid"))

def public(u):
    return u and {k: u[k] for k in ("id", "name", "email", "role")}

def need(admin=False):
    def deco(f):
        @wraps(f)
        def wrap(*a, **kw):
            u = current()
            if not u: return fail("Silakan masuk terlebih dahulu.", 401)
            if admin and u["role"] != "admin": return fail("Akses khusus admin.", 403)
            return f(*a, **kw)
        return wrap
    return deco

def body():
    d = request.get_json(silent=True)
    return d if isinstance(d, dict) else {}

def text(d, k): return str(d.get(k) or "").strip()

def check_new(name, email):
    if not email: return "Email wajib diisi."
    if not re.fullmatch(r"[a-z0-9._%+-]+@cinetix\.com", email): return DOMAIN_ERROR
    if len(name) < 3 or "<" in name or ">" in name:
        return "Nama lengkap minimal 3 karakter dan tanpa tanda < >."

def login_as(uid):
    session.clear()
    session["uid"] = uid
    return jsonify(user=public(current()))

def create(name, email, pw):
    try:
        with transaction() as cur:
            cur.execute("INSERT INTO users(name,email,password,role) VALUES(%s,%s,%s,'user')", (name, email, pw))
            uid = cur.lastrowid
    except pymysql.err.IntegrityError:  # dua pendaftaran email yang sama secara bersamaan
        return fail("Email sudah terdaftar.", 409)
    return login_as(uid)

@app.get("/")
def index(): return render_template("index.html")

@app.get("/admin")
def admin():
    u = current()
    return render_template("admin.html") if u and u["role"] == "admin" else redirect("/")

@app.before_request
def guard_proofs():
    if request.path.startswith("/static/uploads/"):
        u = current()
        if not u or u["role"] != "admin": return fail("Akses khusus admin.", 403)

@app.errorhandler(413)
def too_big(_): return fail("Ukuran bukti maksimal 2 MB.", 413)

@app.errorhandler(pymysql.err.OperationalError)
def db_down(e):
    app.logger.error(friendly_error(e))
    return fail("Database tidak dapat diakses. Silakan coba lagi beberapa saat.", 503)

@app.get("/api/me")
def me(): return jsonify(user=public(current()))

@app.post("/api/register")
def register():
    d = body()
    name, email, pw = text(d, "name"), text(d, "email").lower(), str(d.get("password") or "")
    err = check_new(name, email)
    if err: return fail(err)
    if len(pw) < 6: return fail("Password minimal 6 karakter.")
    if one("SELECT 1 FROM users WHERE email=%s", email): return fail("Email sudah terdaftar.", 409)
    return create(name, email, generate_password_hash(pw))

@app.post("/api/login")
def login():
    d = body()
    email = text(d, "email").lower()
    if not email.endswith("@cinetix.com"): return fail("Hanya email berakhiran @cinetix.com.")
    u = one("SELECT * FROM users WHERE email=%s", email)
    if not u or not u["password"] or not check_password_hash(u["password"], str(d.get("password") or "")):
        return fail("Email atau password salah.", 401)
    return login_as(u["id"])

@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)

@app.get("/api/movies")
def movies(): return jsonify(movies=[dict(m, poster=poster(m["id"])) for m in rows("SELECT * FROM movies WHERE id>=7 ORDER BY id")])

def poster(mid):
    return f"/static/img/poster-{mid}.jpg" if mid >= 7 else None

def show(s):
    d = date.fromisoformat(s["day"])
    month = "Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des".split()[d.month - 1]
    return {"id": s["id"], "time": s["time"], "date": f"{d.day} {month} {d.year}",
            "cinema": s["cinema"], "studio": s["studio"]}

@app.get("/api/movies/<int:mid>/showtimes")
def showtimes(mid):
    q = "SELECT * FROM showtimes WHERE movie_id=%s AND day>=%s ORDER BY day,time"
    return jsonify(showtimes=[show(s) for s in rows(q, mid, date.today().isoformat())])

@app.get("/api/seats")
def seats():
    q = "SELECT seat FROM booked_seats WHERE showtime_id=%s"
    return jsonify(occupied=[r["seat"] for r in rows(q, request.args.get("showtime_id"))])

def ticket(b):
    m = one("SELECT * FROM movies WHERE id=%s", b["movie_id"])
    u = one("SELECT * FROM users WHERE id=%s", b["user_id"])
    s = one("SELECT * FROM showtimes WHERE id=%s", b["showtime_id"])
    return {"id": b["id"], "ticketId": b["code"], "status": b["status"], "total": b["total"],
            "seats": json.loads(b["seats"]), "paymentMethod": b["method"], "bookedAt": b["created"],
            "proofUrl": "/static/uploads/" + b["proof"], "customerName": u["name"], "customerEmail": u["email"],
            "movieTitle": m["title"], "genre": m["genre"], "duration": m["duration"],
            "color": m["color"], "emoji": m["emoji"], "poster": poster(m["id"]), "showtime": show(s)}

def image_ext(h):
    if h.startswith(b"\x89PNG"): return "png"
    if h.startswith(b"\xff\xd8\xff"): return "jpg"
    if h.startswith(b"GIF8"): return "gif"
    if h[:4] == b"RIFF" and h[8:12] == b"WEBP": return "webp"

@app.post("/api/bookings")
@need()
def book():
    f = request.form
    s = one("SELECT * FROM showtimes WHERE id=%s AND movie_id=%s AND day>=%s",
            f.get("showtime_id"), f.get("movie_id"), date.today().isoformat())
    if not s: return fail("Jadwal tidak ditemukan.")
    try: chosen = sorted(set(json.loads(f.get("seats", ""))))
    except (ValueError, TypeError): return fail("Data kursi tidak valid.")
    if not 1 <= len(chosen) <= 6 or not set(chosen) <= SEATS: return fail("Pilih 1 sampai 6 kursi yang valid.")
    if f.get("payment_method") not in METHODS: return fail("Metode pembayaran tidak valid.")
    file = request.files.get("payment_proof")
    data = file.read() if file else b""
    ext = image_ext(data[:12])
    if not ext or not file.mimetype.startswith("image/"): return fail("Unggah bukti berupa gambar (PNG, JPG, GIF, WEBP).")
    if len(data) > 2 * 1024 * 1024: return fail("Ukuran bukti maksimal 2 MB.")
    price = one("SELECT price FROM movies WHERE id=%s", s["movie_id"])["price"]
    name = f"{uuid.uuid4().hex}.{ext}"
    try:
        with transaction() as cur:
            cur.execute("INSERT INTO bookings(code,user_id,movie_id,showtime_id,seats,total,method,proof,status,created)"
                            " VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'pending',%s)",
                            ("CTX-" + secrets.token_hex(4).upper(), session["uid"], s["movie_id"], s["id"],
                             json.dumps(chosen), price * len(chosen), f["payment_method"], name,
                             datetime.now().strftime("%d-%m-%Y %H:%M")))
            bid = cur.lastrowid
            cur.executemany("INSERT INTO booked_seats VALUES(%s,%s,%s)", [(s["id"], x, bid) for x in chosen])
            with open(os.path.join(UPLOADS, name), "wb") as out: out.write(data)
    except pymysql.err.IntegrityError:
        return fail("Kursi sudah dipesan orang lain. Silakan pilih kursi lain.", 409)
    except pymysql.err.OperationalError as e:
        if e.args[0] not in (1205, 1213): raise  # 1205/1213: rebutan kursi (lock timeout / deadlock)
        return fail("Kursi sudah dipesan orang lain. Silakan pilih kursi lain.", 409)
    return jsonify(ticket=ticket(one("SELECT * FROM bookings WHERE id=%s", bid)))

@app.get("/api/my-tickets")
@need()
def mine():
    return jsonify(tickets=[ticket(b) for b in rows("SELECT * FROM bookings WHERE user_id=%s ORDER BY id DESC", session["uid"])])

@app.get("/api/tickets/<code>/qr.svg")
@need()
def ticket_qr(code):
    b, u = one("SELECT * FROM bookings WHERE code=%s", code), current()
    if not b or (b["user_id"] != u["id"] and u["role"] != "admin"): return fail("Tiket tidak ditemukan.", 404)
    if b["status"] == "rejected": return fail("Tiket ditolak.", 409)
    t = ticket(b)
    # Status is left out on purpose: it changes, and the QR must stay the same
    content = f"CINETIX\n{t['ticketId']}\n{t['movieTitle']}\nKursi: {', '.join(t['seats'])}"
    out = io.BytesIO()
    segno.make(content, error="m", micro=False).save(out, kind="svg", scale=5, border=4, light="white")
    return app.response_class(out.getvalue(), mimetype="image/svg+xml")

@app.get("/api/admin/bookings")
@need(admin=True)
def admin_list():
    everything = rows("SELECT * FROM bookings ORDER BY id DESC")
    st = request.args.get("status")
    stats = {k: sum(b["status"] == k for b in everything) for k in ("pending", "verified", "rejected")}
    stats.update(total=len(everything), revenue=sum(b["total"] for b in everything if b["status"] == "verified"))
    return jsonify(bookings=[ticket(b) for b in everything if not st or b["status"] == st], stats=stats)

@app.post("/api/admin/bookings/<int:bid>/verify")
@need(admin=True)
def verify(bid):
    status = {"approve": "verified", "reject": "rejected"}.get(text(body(), "action"))
    if not status: return fail("Aksi tidak valid.")
    with transaction() as cur:
        if not cur.execute("UPDATE bookings SET status=%s WHERE id=%s AND status='pending'", (status, bid)):
            return fail("Transaksi tidak ditemukan atau sudah diproses.", 409)
        if status == "rejected": cur.execute("DELETE FROM booked_seats WHERE booking_id=%s", (bid,))
    return jsonify(ok=True)

def seed():
    init_schema()
    c = connect(autocommit=False)
    cur = c.cursor()
    films = [("Avengers: Doomsday", "Aksi", "2j 31m", 8.5, "13+", 45000, "Para pahlawan dari berbagai dunia bersatu menghadapi Doctor Doom.", "🦸", "#052e16"),
             ("Agak Laen: Menyala Pantiku!", "Komedi", "1j 59m", 8.4, "13+", 35000, "Empat detektif menyamar di panti jompo untuk memburu buronan kasus pembunuhan anak wali kota.", "😂", "#111827"),
             ("3726 MDPL", "Drama", "1j 34m", 8.0, "13+", 40000, "Rangga, pendaki yang memendam cinta pada Andini selama empat tahun, dalam kisah berlatar Gunung Rinjani.", "⛰️", "#1e3a5f"),
             ("Siksa Neraka", "Horor", "1j 38m", 6.5, "17+", 40000, "Empat bersaudara menghadapi siksaan di akhirat atas dosa mereka semasa hidup.", "🔥", "#450a0a"),
             ("Apollo 13", "Fiksi Ilmiah", "2j 20m", 8.0, "13+", 50000, "Misi ke Bulan berubah menjadi perjuangan pulang dengan selamat.", "🚀", "#0b0b14"),
             ("Cars 4: The Speed of Legacy", "Animasi", "1j 45m", 8.0, "SU", 35000, "Lightning McQueen memulai babak baru di lintasan balap.", "🏎️", "#1f1720")]
    for i, m in enumerate(films, 7):
        cur.execute("INSERT IGNORE INTO movies VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)", (i, *m))
        for n in range(4):
            day = (date.today() + timedelta(days=n)).isoformat()
            for t, cin, stu in (("13:00", "CineTix Senayan", "Studio 1"), ("19:30", "CineTix Kemang", "Studio 2")):
                cur.execute("INSERT IGNORE INTO showtimes VALUES(%s,%s,%s,%s,%s,%s)", (f"{i}-{day}-{t}", i, day, t, cin, stu))
    cur.execute("INSERT IGNORE INTO users(name,email,password,role) VALUES(%s,%s,%s,'admin')",
              ("Admin CineTix", "admin@cinetix.com", generate_password_hash("admin123")))
    if os.environ.get("ADMIN_PASSWORD"):  # ganti password bawaan saat di-hosting
        cur.execute("UPDATE users SET password=%s WHERE email='admin@cinetix.com'",
                    (generate_password_hash(os.environ["ADMIN_PASSWORD"]),))
    c.commit(); c.close()

try:
    seed()
except pymysql.err.OperationalError as e:
    sys.exit(friendly_error(e))
seeded_on = date.today()

@app.before_request
def refresh_showtimes():
    """Server hosting menyala terus, jadi jadwal 4 hari ke depan diisi ulang setiap ganti hari."""
    global seeded_on
    if seeded_on != date.today():
        seed()
        seeded_on = date.today()

if __name__ == "__main__":
    app.run(port=5000)
