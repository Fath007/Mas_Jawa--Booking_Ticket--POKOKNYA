# CineTix — Pemesanan Tiket Bioskop (Flask + MySQL)

Isi: [1. Menjalankan di Windows](#1-menjalankan-di-windows) · [2. Hosting di Railway](#2-hosting-di-railway) · [3. Penjelasan untuk dosen](#3-penjelasan-untuk-dosen)

## Struktur folder

    cinetix/
    ├── app.py                backend Flask
    ├── database.py           koneksi MySQL
    ├── migrate_to_mysql.py   pindah data SQLite ke MySQL
    ├── requirements.txt      daftar library
    ├── Procfile              perintah start di Railway
    ├── .python-version       versi Python di Railway
    ├── .gitignore            file yang tidak boleh diunggah
    ├── sql/schema.sql
    ├── templates/            index.html, admin.html
    ├── static/css/style.css
    ├── static/js/            app.js, toast.js
    ├── static/img/           poster-7.jpg s.d. poster-12.jpg, qris.jpg
    └── cinetix.db            data lama (hanya di laptop)

## 1. Menjalankan di Windows

Syarat: Python dan MySQL Server sudah terpasang dan MySQL menyala.

**a. Buat user database (sekali saja),** di *MySQL Command Line Client* sebagai root:

```sql
CREATE DATABASE IF NOT EXISTS cinetix CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'cinetix'@'localhost' IDENTIFIED BY 'password_anda';
CREATE USER IF NOT EXISTS 'cinetix'@'127.0.0.1' IDENTIFIED BY 'password_anda';
GRANT ALL PRIVILEGES ON cinetix.* TO 'cinetix'@'localhost';
GRANT ALL PRIVILEGES ON cinetix.* TO 'cinetix'@'127.0.0.1';
exit
```

**b. Di CMD** (sesuaikan alamat folder dan password):

```bat
cd /d D:\WEB-DASAR\cinetix
set CINETIX_DB_USER=cinetix
set CINETIX_DB_PASSWORD=password_anda
pip install -r requirements.txt
python migrate_to_mysql.py
python app.py
```

Di **PowerShell** (terminal VS Code, ada tulisan `PS`), dua baris `set` diganti:

```powershell
$env:CINETIX_DB_USER="cinetix"
$env:CINETIX_DB_PASSWORD="password_anda"
```

Buka http://127.0.0.1:5000. Hentikan dengan `Ctrl + C`. `pip install` dan migrasi cukup sekali.

| Masalah | Solusi |
|---|---|
| `Access denied` | user atau password salah; ulangi baris `set` |
| `Can't connect` | layanan MySQL belum menyala |
| `'python' is not recognized` | pakai `py` dan `py -m pip` |

## 2. Hosting di Railway

`python app.py` hanya untuk laptop. Di Railway, aplikasi dijalankan oleh Gunicorn sesuai `Procfile`.
Tampilan menu Railway bisa berubah sewaktu-waktu.

**Biaya:** paket *Free* hanya boleh 1 volume per proyek, dan database memakai volume juga. Supaya bukti pembayaran
tidak hilang saat deploy ulang, pakai *Trial* (kredit sekali, 30 hari) atau *Hobby* (berbayar).

### Langkah 1 — Unggah ke GitHub
Pastikan `static/img` berisi poster dan `qris.jpg`. Buat repository **Private** di github.com, lalu:

```bat
cd /d D:\WEB-DASAR\cinetix
git init
git add .
git status
git commit -m "CineTix siap hosting"
git branch -M main
git remote add origin https://github.com/USERNAME/cinetix.git
git push -u origin main
```

Saat `git status`, pastikan `cinetix.db` dan `.secret_key` **tidak** muncul. Kalau folder ini sudah pernah
di-commit sebelumnya, keluarkan dulu: `git rm -r --cached cinetix.db .secret_key static/uploads`
(abaikan bagian yang memang belum pernah di-commit).

### Langkah 2 — Buat database
Di railway.com: **New Project → Database → MySQL**. Tunggu sampai aktif.

### Langkah 3 — Pindahkan data dari laptop
1. Buka service MySQL → **Settings → Networking** → aktifkan akses publik (TCP Proxy).
2. Di tab **Variables**, lihat `MYSQL_PUBLIC_URL`. Bentuknya `mysql://root:PASSWORD@HOST:PORT/railway`.
3. Di CMD:

```bat
cd /d D:\WEB-DASAR\cinetix
set CINETIX_DB_HOST=HOST
set CINETIX_DB_PORT=PORT
set CINETIX_DB_USER=root
set CINETIX_DB_PASSWORD=PASSWORD
set CINETIX_DB_NAME=railway
python migrate_to_mysql.py
```

4. Setelah berhasil, matikan lagi akses publik database, lalu tutup CMD itu.

Lakukan ini **sebelum** aplikasi online pertama kali.

### Langkah 4 — Deploy aplikasi
Di proyek yang sama: **New → GitHub Repo**, pilih `cinetix`. Deploy pertama boleh gagal karena variabel belum ada.
Buka service aplikasi → **Variables**, tambahkan:

| Nama | Nilai |
|---|---|
| `CINETIX_DB_HOST` | `${{MySQL.MYSQLHOST}}` |
| `CINETIX_DB_PORT` | `${{MySQL.MYSQLPORT}}` |
| `CINETIX_DB_USER` | `${{MySQL.MYSQLUSER}}` |
| `CINETIX_DB_PASSWORD` | `${{MySQL.MYSQLPASSWORD}}` |
| `CINETIX_DB_NAME` | `${{MySQL.MYSQLDATABASE}}` |
| `SECRET_KEY` | teks acak baru |
| `ADMIN_PASSWORD` | password admin baru (jangan `admin123`) |
| `TZ` | `Asia/Jakarta` |

`MySQL` harus sama dengan nama service database Anda. Buat `SECRET_KEY` dengan:

    python -c "import secrets; print(secrets.token_hex(32))"

### Langkah 5 — Volume bukti pembayaran
Klik kanan kanvas proyek → **Volume**, hubungkan ke service aplikasi, mount path: `/app/static/uploads`.

### Langkah 6 — Buat alamat web
Service aplikasi → **Settings → Networking → Generate Domain**. Klik **Deploy** bila ada perubahan yang menunggu.

### Langkah 7 — Periksa
- [ ] Daftar film dan poster tampil
- [ ] Daftar akun, pesan 1 kursi, QR muncul, jam pemesanan sesuai WIB
- [ ] Login admin dengan `ADMIN_PASSWORD`, lihat bukti, terima dan tolak
- [ ] Deploy ulang, lalu bukti pembayaran yang baru masih bisa dibuka

Bukti pembayaran **lama** dari laptop tidak ikut online (tidak diunggah ke GitHub karena data pribadi).
Kalau ada error, buka **Deployments → View Logs**.

Memperbarui web: `git add .`, `git commit -m "perubahan"`, `git push`.

## 3. Penjelasan untuk dosen

**Apa ini?** CineTix adalah web pemesanan tiket bioskop. Pengguna mendaftar dengan email `@cinetix.com`, memilih
film, jadwal, dan maksimal 6 kursi, membayar (GoPay, OVO, DANA, BRI, atau kartu), lalu mengunggah bukti.
Admin memeriksa bukti dan menerima atau menolaknya. Pengguna mendapat e-tiket dengan QR.
Pembayaran diverifikasi **manual**; web tidak terhubung ke payment gateway.

**Teknologi**

| Bagian | Teknologi |
|---|---|
| Tampilan | HTML, CSS, JavaScript |
| Server | Python Flask |
| Database | MySQL, diakses dengan PyMySQL dan SQL manual (tanpa ORM) |
| QR | segno (SVG) |
| Hosting | Railway + Gunicorn |

    Browser ──HTTP/JSON──► Flask (Gunicorn) ──SQL──► MySQL
                              └──► static/uploads (bukti bayar)

**Alur pemesanan:** server memeriksa login, jadwal, kursi, metode, dan jenis gambar → harga dihitung di server →
pesanan dan kursi disimpan dalam satu transaksi → status `pending` → admin mengubahnya menjadi `verified`,
atau `rejected` dan kursinya dibebaskan.

**Keamanan:** password disimpan sebagai hash; query memakai parameter (`%s`) untuk mencegah SQL injection;
bukti pembayaran hanya bisa dibuka admin; primary key `(showtime_id, seat)` mencegah kursi dipesan ganda.

**Keterbatasan (jujur bila ditanya):** belum ada payment gateway, verifikasi email, reset password, pembatasan
percobaan login, dan pemindai QR di pintu masuk. Daftar film masih ditulis di kode.

**Pertanyaan yang mungkin muncul**
- *Kenapa pindah dari SQLite ke MySQL?* MySQL berjalan sebagai server terpisah dan lebih cocok untuk banyak pengguna serentak dan hosting.
- *Dua orang memesan kursi yang sama?* Satu berhasil; yang lain ditolak database dan menerima pesan 409.
- *Apa itu transaksi?* Beberapa perubahan yang berhasil semua atau batal semua.

## ERD

    users                      movies
    ─────────────              ─────────────
    PK id                      PK id
       name                       title, genre, duration
    UQ email                      rating, age, price
       password, role             description, emoji, color
         │ 1                        │ 1          │ 1
         │                          │            │
         │ N                        │ N          │ N
         │      bookings ───────────┘          showtimes
         │      ─────────────                  ─────────────
         └────► PK id               N      1   PK id (teks)
                UQ code             ◄──────────FK movie_id
                FK user_id                        day, time
                FK movie_id                       cinema, studio
                FK showtime_id                      │ 1
                   seats, total, method             │
                   proof, status, created           │
                     │ 1                            │
                     │ N                            │ N
                booked_seats ◄──────────────────────┘
                ─────────────
                PK (showtime_id, seat)
                FK showtime_id
                FK booking_id

| Relasi | ON DELETE | Alasan |
|---|---|---|
| bookings → users, movies, showtimes | RESTRICT | riwayat transaksi tidak boleh ikut hilang |
| showtimes → movies | RESTRICT | film yang punya jadwal tidak bisa dihapus |
| booked_seats → showtimes | RESTRICT | sama |
| booked_seats → bookings | CASCADE | kursi tidak berarti tanpa pesanannya |

## File lama → perubahan

| File | Perubahan |
|---|---|
| `app.py` | `sqlite3` diganti PyMySQL; `one()`/`rows()` memakai cursor; transaksi dengan commit/rollback; `seed()` untuk MySQL; penanganan server mati |
| `database.py` | **baru**: `DB_CONFIG`, koneksi, pembuatan database dan tabel |
| `sql/schema.sql` | **baru**: DDL dan foreign key |
| `migrate_to_mysql.py` | **baru**: pindah data sekali jalan |
| `requirements.txt` | ditambah `PyMySQL[rsa]` (termasuk dukungan login MySQL 8) dan `segno` |
| `cinetix.db` | hanya dibaca oleh skrip migrasi |
| HTML, CSS, JS | tidak diubah |

## Query yang diubah dari `?` ke `%s`

| Bagian | Query |
|---|---|
| `current`, `ticket` | `SELECT * FROM users WHERE id=%s` |
| `create` | `INSERT INTO users(name,email,password,role) VALUES(%s,%s,%s,'user')` |
| `register` | `SELECT 1 FROM users WHERE email=%s` |
| `login` | `SELECT * FROM users WHERE email=%s` |
| `showtimes` | `SELECT * FROM showtimes WHERE movie_id=%s AND day>=%s ORDER BY day,time` |
| `seats` | `SELECT seat FROM booked_seats WHERE showtime_id=%s` |
| `ticket` | `SELECT * FROM movies WHERE id=%s`, `SELECT * FROM showtimes WHERE id=%s` |
| `book` | `SELECT * FROM showtimes WHERE id=%s AND movie_id=%s AND day>=%s` |
| `book` | `SELECT price FROM movies WHERE id=%s` |
| `book` | `INSERT INTO bookings(...) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'pending',%s)` |
| `book` | `INSERT INTO booked_seats VALUES(%s,%s,%s)`, `SELECT * FROM bookings WHERE id=%s` |
| `mine` | `SELECT * FROM bookings WHERE user_id=%s ORDER BY id DESC` |
| `ticket_qr` | `SELECT * FROM bookings WHERE code=%s` |
| `verify` | `UPDATE bookings SET status=%s WHERE id=%s AND status='pending'` |
| `verify` | `DELETE FROM booked_seats WHERE booking_id=%s` |
| `seed` | `INSERT IGNORE INTO movies / showtimes / users` |

## Hasil query setelah migrasi (untuk presentasi)

    SELECT 'users' AS tabel, COUNT(*) AS jumlah FROM users
    UNION ALL SELECT 'movies', COUNT(*) FROM movies
    UNION ALL SELECT 'showtimes', COUNT(*) FROM showtimes
    UNION ALL SELECT 'bookings', COUNT(*) FROM bookings
    UNION ALL SELECT 'booked_seats', COUNT(*) FROM booked_seats;

| tabel | jumlah |
|---|---|
| users | 2 |
| movies | 12 |
| showtimes | 108 |
| bookings | 2 |
| booked_seats | 2 |

Angka `showtimes` bertambah bila `app.py` dijalankan pada tanggal baru (jadwal 4 hari ke depan).

## Hasil pengujian

Diuji di Linux dengan MariaDB 10.11. Gunicorn diuji dengan perintah di `Procfile`.
**Deploy di Railway, MySQL 8, dan tampilan di browser belum diuji** oleh pembuat panduan ini.
