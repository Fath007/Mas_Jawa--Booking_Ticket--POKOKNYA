-- Skema CineTix untuk MySQL 8 / MariaDB 10.4+
-- Dipakai dua cara: diimpor manual, atau dibaca otomatis oleh database.py
CREATE DATABASE IF NOT EXISTS cinetix CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cinetix;

-- Kolom ber-COLLATE utf8mb4_bin membedakan huruf besar/kecil, sama seperti di SQLite
CREATE TABLE IF NOT EXISTS users (
  id       INT AUTO_INCREMENT PRIMARY KEY,
  name     TEXT NOT NULL,
  email    VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
  password VARCHAR(255),
  role     VARCHAR(10) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS movies (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  title       VARCHAR(150) NOT NULL,
  genre       VARCHAR(60),
  duration    VARCHAR(20),
  rating      FLOAT,
  age         VARCHAR(10),
  price       INT NOT NULL,
  description TEXT,
  emoji       VARCHAR(16),
  color       VARCHAR(20)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS showtimes (
  id       VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  movie_id INT NOT NULL,
  day      DATE NOT NULL,
  time     VARCHAR(5) NOT NULL,
  cinema   VARCHAR(100),
  studio   VARCHAR(50),
  CONSTRAINT fk_showtimes_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bookings (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
  user_id     INT NOT NULL,
  movie_id    INT NOT NULL,
  showtime_id VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  seats       TEXT NOT NULL,
  total       INT NOT NULL,
  method      VARCHAR(20) NOT NULL,
  proof       VARCHAR(100),
  status      VARCHAR(10) NOT NULL,
  created     VARCHAR(20),
  CONSTRAINT fk_bookings_user     FOREIGN KEY (user_id)     REFERENCES users(id)     ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_movie    FOREIGN KEY (movie_id)    REFERENCES movies(id)    ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_showtime FOREIGN KEY (showtime_id) REFERENCES showtimes(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS booked_seats (
  showtime_id VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  seat        VARCHAR(4)  CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  booking_id  INT NOT NULL,
  PRIMARY KEY (showtime_id, seat),
  CONSTRAINT fk_seats_showtime FOREIGN KEY (showtime_id) REFERENCES showtimes(id) ON DELETE RESTRICT,
  CONSTRAINT fk_seats_booking  FOREIGN KEY (booking_id)  REFERENCES bookings(id)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
