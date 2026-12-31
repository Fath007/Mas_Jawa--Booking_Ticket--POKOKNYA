// ===== CineTix App (Frontend terhubung ke Flask API) =====
// Fungsi-fungsi yang dipanggil dari onclick HTML tetap dipertahankan namanya.

// ---------- Helper fetch API ----------
async function api(path, options = {}) {
  const opts = { credentials: "same-origin", ...options };
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }
  let res;
  try { res = await fetch(path, opts); }
  catch (e) { throw new Error("Tidak dapat terhubung ke server."); }
  let data = null;
  try { data = await res.json(); } catch (e) { /* tanpa body JSON */ }
  if (!res.ok) throw new Error((data && data.error) || ("HTTP " + res.status));
  return data;
}

// ---------- Konfigurasi kursi ----------
const ROWS = ["A", "B", "C", "D", "E", "F", "G", "H"];
const SEATS_PER_ROW = 10;

// ---------- State ----------
let MOVIES = [];
let currentMovie = null;
let currentShowtime = null;
let selectedSeats = [];
let occupiedSeats = [];
let currentUser = null;

// Label metode pembayaran (nilai radio dikirim ke backend)
const METHOD_LABELS = {
  gopay: "GoPay",
  ovo: "OVO",
  dana: "DANA",
  bri: "Transfer Bank BRI",
  credit: "Kartu Kredit/Debit"
};

// Metadata status pembayaran dinamis
const STATUS_META = {
  pending:  { label: "MENUNGGU VERIFIKASI", badge: "status-pending",
              msg: "Pesanan terkirim. Pembayaran menunggu verifikasi admin. E-ticket berstatus Menunggu Verifikasi sampai disetujui." },
  verified: { label: "LUNAS", badge: "status-verified",
              msg: "Pembayaran berhasil dan diverifikasi admin. E-ticket Anda sudah siap." },
  rejected: { label: "DITOLAK", badge: "status-rejected",
              msg: "Maaf, pembayaran ditolak. Kursi telah dibebaskan. Silakan pesan ulang dengan bukti pembayaran yang valid." }
};

// ===== Auth =====
function updateAuthUI() {
  const authArea = document.getElementById("auth-area");
  const userArea = document.getElementById("user-area");
  const greeting = document.getElementById("user-greeting");
  const adminLink = document.getElementById("nav-admin");

  if (currentUser) {
    authArea.style.display = "none";
    userArea.style.display = "flex";
    greeting.textContent = `Halo, ${currentUser.name.split(" ")[0]}`;
    if (adminLink) adminLink.style.display = currentUser.role === "admin" ? "inline" : "none";
  } else {
    authArea.style.display = "flex";
    userArea.style.display = "none";
    if (adminLink) adminLink.style.display = "none";
  }
}

function openAuthModal(tab = "login") {
  document.getElementById("auth-modal").style.display = "flex";
  switchAuthTab(tab);
}

function closeAuthModal() {
  document.getElementById("auth-modal").style.display = "none";
}

function switchAuthTab(tab) {
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const tabLogin = document.getElementById("tab-login");
  const tabRegister = document.getElementById("tab-register");

  if (tab === "login") {
    loginForm.style.display = "block";
    registerForm.style.display = "none";
    tabLogin.classList.add("active");
    tabRegister.classList.remove("active");
  } else {
    loginForm.style.display = "none";
    registerForm.style.display = "block";
    tabLogin.classList.remove("active");
    tabRegister.classList.add("active");
  }
}

async function doRegister() {
  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const password = document.getElementById("reg-password").value;

  if (!name || name.length < 3) { toast("Nama lengkap minimal 3 karakter."); return; }
  if (emailError(email)) { toast(emailError(email)); document.getElementById("reg-email").focus(); return; }
  if (!password || password.length < 6) { toast("Password minimal 6 karakter."); return; }

  await busy(document.querySelector('[onclick="doRegister()"]'), "Mendaftarkan...", async () => {
  try {
    const data = await api("/api/register", { method: "POST", body: { name, email, password } });
    currentUser = data.user;
    updateAuthUI();
    closeAuthModal();
    toast(`Selamat datang, ${name}! Akun berhasil dibuat.`, "success");
  } catch (err) {
    toast(err.message);
    if (/terdaftar/i.test(err.message)) switchAuthTab("login");
  }
  });
}

async function doLogin() {
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const password = document.getElementById("login-password").value;

  if (!email || !password) { toast("Email dan password harus diisi."); return; }
  if (!email.endsWith("@cinetix.com")) { toast("Hanya email berakhiran @cinetix.com."); return; }

  await busy(document.querySelector('[onclick="doLogin()"]'), "Memproses...", async () => {
  try {
    const data = await api("/api/login", { method: "POST", body: { email, password } });
    currentUser = data.user;
    updateAuthUI();
    closeAuthModal();
  } catch (err) {
    toast(err.message);
  }
  });
}

function emailError(email) {
  if (!email) return "Email wajib diisi.";
  if (!/^[a-z0-9._%+-]+@cinetix\.com$/.test(email)) return "Pendaftaran hanya boleh menggunakan email @cinetix.com. Gunakan email seperti nama@cinetix.com.";
  return "";
}

async function logout() {
  if (!confirm("Yakin ingin keluar?")) return;
  try { await api("/api/logout", { method: "POST" }); } catch (e) { /* lanjut */ }
  currentUser = null;
  selectedSeats = [];
  occupiedSeats = [];
  updateAuthUI();
  showHome();
}

function requireLogin(actionName = "melanjutkan") {
  if (!currentUser) {
    toast(`Silakan masuk atau daftar terlebih dahulu untuk ${actionName}.`);
    openAuthModal("login");
    return false;
  }
  return true;
}

// ===== Navigasi antar view =====
function showView(viewId) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById(viewId).classList.add("active");

  document.querySelectorAll(".nav-link").forEach(l => l.classList.remove("active"));
  if (viewId === "home-view") document.getElementById("nav-home")?.classList.add("active");
  if (viewId === "tickets-view") document.getElementById("nav-tickets")?.classList.add("active");

  window.scrollTo(0, 0);
}

function showHome() {
  showView("home-view");
  renderMovies();
}

async function showMyTickets() {
  showView("tickets-view");
  await renderTickets();
}

function backToDetail() {
  if (currentMovie) showMovieDetail(currentMovie.id);
  else showHome();
}

// ===== Render daftar film (data dari API) =====
function renderMovies() {
  const grid = document.getElementById("movies-grid");
  if (!MOVIES.length) return;
  grid.innerHTML = MOVIES.map(m => `
    <div class="movie-card" onclick="showMovieDetail(${m.id})">
      <div class="movie-poster" style="background: ${m.color}">
        ${m.poster ? `<img class="poster-img" src="${m.poster}" alt="">` : m.emoji}
      </div>
      <div class="movie-info">
        <div class="movie-genre">${m.genre}</div>
        <div class="movie-title">${m.title}</div>
        <div class="movie-meta">
          <span>${m.duration}</span>
          <span class="movie-rating">★ ${m.rating}</span>
          <span>${m.age}</span>
        </div>
        <div class="movie-price">Rp ${Number(m.price).toLocaleString("id-ID")}</div>
        <button class="btn-pesan" onclick="event.stopPropagation(); showMovieDetail(${m.id})">
          🎟 Pesan Tiket
        </button>
      </div>
    </div>
  `).join("");
}

// ===== Detail film + jadwal dari API =====
async function showMovieDetail(movieId) {
  currentMovie = MOVIES.find(m => m.id === movieId);
  if (!currentMovie) return;

  selectedSeats = [];
  currentShowtime = null;

  try {
    const data = await api(`/api/movies/${movieId}/showtimes`);
    currentMovie.showtimes = data.showtimes;
  } catch (err) {
    toast("Gagal memuat jadwal tayang: " + err.message);
    return;
  }

  const header = document.getElementById("detail-header");
  header.innerHTML = `
    <div class="detail-poster" style="background: ${currentMovie.color}">
      ${currentMovie.poster ? `<img class="poster-img" src="${currentMovie.poster}" alt="">` : currentMovie.emoji}
    </div>
    <div class="detail-info">
      <h1>${currentMovie.title}</h1>
      <div class="genre">${currentMovie.genre}</div>
      <p class="desc">${currentMovie.description}</p>
      <div class="detail-meta">
        <span>⏱ ${currentMovie.duration}</span>
        <span>★ ${currentMovie.rating}</span>
        <span>🎭 ${currentMovie.age}</span>
        <span>💰 Rp ${Number(currentMovie.price).toLocaleString("id-ID")}</span>
      </div>
    </div>
  `;

  const list = document.getElementById("showtimes-list");
  list.innerHTML = currentMovie.showtimes.map(st => `
    <div class="showtime-card" onclick="selectShowtime('${st.id}')">
      <div class="time">${st.time} WIB</div>
      <div class="date">${st.date}</div>
      <div class="cinema">📍 ${st.cinema} · ${st.studio}</div>
      <div class="price">Rp ${Number(currentMovie.price).toLocaleString("id-ID")} / kursi</div>
    </div>
  `).join("");

  showView("detail-view");
}

// ===== Pilih jadwal & kursi =====
async function selectShowtime(showtimeId) {
  currentShowtime = currentMovie.showtimes.find(s => s.id === showtimeId);
  if (!currentShowtime) return;

  selectedSeats = [];
  try {
    const data = await api(`/api/seats?movie_id=${currentMovie.id}&showtime_id=${encodeURIComponent(currentShowtime.id)}`);
    occupiedSeats = data.occupied;
  } catch (e) {
    occupiedSeats = [];
  }

  renderSeatMap();
  updateSummary();

  const header = document.getElementById("seat-header");
  header.innerHTML = `
    <h2>${currentMovie.title}</h2>
    <div class="meta">
      📍 ${currentShowtime.cinema} · ${currentShowtime.studio}<br>
      📅 ${currentShowtime.date} · ⏰ ${currentShowtime.time} WIB
    </div>
  `;

  showView("seat-view");
}

async function refreshSeats() {
  try {
    occupiedSeats = (await api(`/api/seats?movie_id=${currentMovie.id}&showtime_id=${encodeURIComponent(currentShowtime.id)}`)).occupied;
    selectedSeats = selectedSeats.filter(s => !occupiedSeats.includes(s));
    renderSeatMap();
    updateSummary();
  } catch (e) { toast(e.message); }
}

function renderSeatMap() {
  const map = document.getElementById("seat-map");
  let html = "";
  ROWS.forEach(row => {
    html += `<div class="seat-row"><span class="row-label">${row}</span>`;
    for (let i = 1; i <= SEATS_PER_ROW; i++) {
      const seatId = `${row}${i}`;
      let cls = "available";
      if (occupiedSeats.includes(seatId)) cls = "occupied";
      else if (selectedSeats.includes(seatId)) cls = "selected";

      html += `<button class="seat ${cls}"
                data-seat="${seatId}"
                onclick="toggleSeat('${seatId}')"
                ${cls === "occupied" ? "disabled" : ""}>
                ${i}
              </button>`;
    }
    html += `</div>`;
  });
  map.innerHTML = html;
}

function toggleSeat(seatId) {
  if (occupiedSeats.includes(seatId)) return;

  const idx = selectedSeats.indexOf(seatId);
  if (idx > -1) {
    selectedSeats.splice(idx, 1);
  } else {
    if (selectedSeats.length >= 6) {
      toast("Maksimal 6 kursi per transaksi.");
      return;
    }
    selectedSeats.push(seatId);
  }
  selectedSeats.sort();
  renderSeatMap();
  updateSummary();
}

function updateSummary() {
  const content = document.getElementById("summary-content");
  const btn = document.getElementById("btn-book");

  if (selectedSeats.length === 0) {
    content.innerHTML = `<p class="empty-msg">Pilih kursi untuk melihat ringkasan</p>`;
    btn.disabled = true;
    return;
  }

  const total = selectedSeats.length * Number(currentMovie.price);
  content.innerHTML = `
    <div class="summary-row">
      <span class="label">Film</span>
      <span>${currentMovie.title}</span>
    </div>
    <div class="summary-row">
      <span class="label">Jadwal</span>
      <span>${currentShowtime.time}</span>
    </div>
    <div class="summary-row">
      <span class="label">Kursi Dipilih</span>
      <span>${selectedSeats.length} kursi</span>
    </div>
    <div class="summary-seats">
      ${selectedSeats.map(s => `<span class="seat-tag">${s}</span>`).join("")}
    </div>
    <div class="summary-total">
      <span>Total</span>
      <span class="price">Rp ${total.toLocaleString("id-ID")}</span>
    </div>
  `;
  btn.disabled = false;
}

// ===== Pembayaran: kirim pesanan + bukti ke backend =====
function goToPayment() {
  if (selectedSeats.length === 0) return;
  if (!requireLogin("memesan tiket")) return;

  const total = selectedSeats.length * Number(currentMovie.price);
  const content = document.getElementById("payment-summary-content");
  content.innerHTML = `
    <div class="payment-summary-row">
      <span class="label">Pemesan</span>
      <span><strong>${currentUser.name}</strong></span>
    </div>
    <div class="payment-summary-row">
      <span class="label">Film</span>
      <span>${currentMovie.title}</span>
    </div>
    <div class="payment-summary-row">
      <span class="label">Bioskop</span>
      <span>${currentShowtime.cinema}</span>
    </div>
    <div class="payment-summary-row">
      <span class="label">Jadwal</span>
      <span>${currentShowtime.date} · ${currentShowtime.time}</span>
    </div>
    <div class="payment-summary-row">
      <span class="label">Studio</span>
      <span>${currentShowtime.studio}</span>
    </div>
    <div class="payment-summary-row">
      <span class="label">Kursi</span>
      <span>${selectedSeats.length} kursi</span>
    </div>
    <div class="payment-seats">
      ${selectedSeats.map(s => `<span class="seat-tag">${s}</span>`).join("")}
    </div>
    <div class="payment-total-box">
      <span>Total Pembayaran</span>
      <span class="price">Rp ${total.toLocaleString("id-ID")}</span>
    </div>
  `;

  document.querySelectorAll(".pay-total").forEach(el => el.textContent = `Rp ${total.toLocaleString("id-ID")}`);
  updatePayPanel();
  showView("payment-view");
}

async function backToSeats() {
  showView("seat-view");
  await refreshSeats();
}

async function processPayment() {
  if (selectedSeats.length === 0 || document.getElementById("btn-pay").disabled) return;

  const fileInput = document.getElementById("payment-proof");
  const file = fileInput && fileInput.files[0];
  if (!file) {
    toast("Unggah bukti pembayaran (gambar) terlebih dahulu.");
    if (fileInput) fileInput.focus();
    return;
  }

  const methodEl = document.querySelector('input[name="payment"]:checked');
  const fd = new FormData();
  fd.append("movie_id", currentMovie.id);
  fd.append("showtime_id", currentShowtime.id);
  fd.append("seats", JSON.stringify(selectedSeats));
  fd.append("payment_method", methodEl ? methodEl.value : "gopay");
  fd.append("payment_proof", file);

  const btn = document.getElementById("btn-pay");
  btn.disabled = true;
  btn.textContent = "Mengunggah Bukti...";

  try {
    const data = await api("/api/bookings", { method: "POST", body: fd });
    renderETicket(data.ticket);
    selectedSeats = [];
    if (fileInput) fileInput.value = "";
    const preview = document.getElementById("proof-preview");
    if (preview) { preview.style.display = "none"; preview.src = ""; }
    btn.disabled = false;
    btn.textContent = "Bayar Sekarang";
    document.getElementById("proof-remove").hidden = true;
    showView("confirm-view");
  } catch (err) {
    btn.disabled = false;
    btn.textContent = "Bayar Sekarang";
    toast(err.message);
    // Segarkan kursi bila ada yang berubah status
    if (currentMovie && currentShowtime) {
      try {
        const d = await api(`/api/seats?movie_id=${currentMovie.id}&showtime_id=${encodeURIComponent(currentShowtime.id)}`);
        occupiedSeats = d.occupied;
        renderSeatMap();
      } catch (e) { /* abaikan */ }
    }
  }
}

function renderETicket(ticket, target = "e-ticket") {
  const meta = STATUS_META[ticket.status] || STATUS_META.pending;
  const confirmMsg = target === "e-ticket" && document.getElementById("confirm-msg");
  if (confirmMsg) confirmMsg.textContent = meta.msg;
  if (target === "e-ticket") document.querySelector("#confirm-view h2").textContent =
    { pending: "Pesanan Terkirim", verified: "Pembayaran Berhasil!", rejected: "Pembayaran Ditolak" }[ticket.status];

  const methodLabel = METHOD_LABELS[ticket.paymentMethod] || ticket.paymentMethod || "-";

  document.getElementById(target).innerHTML = `
    <div class="e-ticket-top">
      <div class="brand">▶ CineTix</div>
      <div class="status ${meta.badge}">${meta.label}</div>
    </div>
    <div class="e-ticket-body">
      <div class="e-ticket-header">
        <div class="e-ticket-poster" style="background: ${ticket.color}">${ticket.poster ? `<img class="poster-img" src="${ticket.poster}" alt="">` : ticket.emoji}</div>
        <div class="e-ticket-info">
          <h3>${ticket.movieTitle}</h3>
          <p>${ticket.genre || ""} · ${ticket.duration || ""}</p>
          <p style="margin-top:6px; color:var(--red); font-weight:600;">E-TICKET / BUKTI PEMESANAN</p>
        </div>
      </div>
      <div class="e-ticket-details">
        <div class="item" style="grid-column: 1 / -1; background:rgba(229,9,20,0.08); padding:10px 12px; border-radius:8px; margin-bottom:4px;">
          <span>Nama Pemesan</span>
          <strong style="font-size:1.05rem;">${ticket.customerName || "-"}</strong>
        </div>
        <div class="item">
          <span>Bioskop</span>
          <strong>${ticket.showtime.cinema}</strong>
        </div>
        <div class="item">
          <span>Studio</span>
          <strong>${ticket.showtime.studio}</strong>
        </div>
        <div class="item">
          <span>Tanggal</span>
          <strong>${ticket.showtime.date}</strong>
        </div>
        <div class="item">
          <span>Waktu</span>
          <strong>${ticket.showtime.time} WIB</strong>
        </div>
        <div class="item">
          <span>Kursi</span>
          <strong>${ticket.seats.join(", ")}</strong>
        </div>
        <div class="item">
          <span>Jumlah</span>
          <strong>${ticket.seats.length} Tiket</strong>
        </div>
        <div class="item">
          <span>Metode Bayar</span>
          <strong>${methodLabel}</strong>
        </div>
        <div class="item">
          <span>Status Bayar</span>
          <strong>${meta.label}</strong>
        </div>
        <div class="item">
          <span>Total Bayar</span>
          <strong style="color:var(--red)">Rp ${Number(ticket.total).toLocaleString("id-ID")}</strong>
        </div>
      </div>
      <div class="qr-section">
        ${ticket.status === "rejected" ? "" : `<img class="qr-img" src="/api/tickets/${ticket.ticketId}/qr.svg" alt="QR tiket ${ticket.ticketId}">`}
        <div class="ticket-id">${ticket.ticketId}</div>
        <div class="barcode"></div>
        <div style="font-size:0.75rem; color:var(--text-muted); margin-top:4px;">Scan QR di pintu masuk bioskop</div>
      </div>
    </div>
    <div class="e-ticket-footer">
      <strong>Bukti Pemesanan Resmi CineTix</strong><br>
      Atas nama: <strong>${ticket.customerName || "-"}</strong><br>
      Dibuat: ${ticket.bookedAt || "-"}<br>
      Status: ${meta.label}. ${ticket.status === "verified"
        ? "Tunjukkan tiket ini (layar HP atau cetak) kepada petugas di pintu masuk."
        : ticket.status === "pending"
          ? "Tunggu konfirmasi admin sebelum tiket dianggap sah."
          : "Pesanan ditolak; silakan melakukan pemesanan ulang."}
      <br>Tiket hanya berlaku untuk jadwal yang tertera. Tidak dapat dipindahtangankan.
    </div>
  `;
}

function printTicket() {
  window.print();
}

// ===== Tiket Saya (dari API, status dinamis) =====
async function renderTickets() {
  const list = document.getElementById("tickets-list");

  if (!currentUser) {
    list.innerHTML = `
      <div class="empty-tickets">
        <p>Silakan masuk terlebih dahulu untuk melihat tiket Anda.</p>
        <button class="btn btn-primary" onclick="openAuthModal('login')">Masuk / Daftar</button>
      </div>
    `;
    return;
  }

  let tickets = [];
  try {
    const data = await api("/api/my-tickets");
    tickets = data.tickets;
  } catch (err) {
    list.innerHTML = `<div class="empty-tickets"><p>Gagal memuat tiket: ${err.message}</p></div>`;
    return;
  }

  if (tickets.length === 0) {
    list.innerHTML = `
      <div class="empty-tickets">
        <p>Belum ada tiket yang dipesan.</p>
        <button class="btn btn-primary" onclick="showHome()">Pesan Tiket Sekarang</button>
      </div>
    `;
    return;
  }

  list.innerHTML = tickets.map(t => {
    const meta = STATUS_META[t.status] || STATUS_META.pending;
    const methodLabel = METHOD_LABELS[t.paymentMethod] || t.paymentMethod || "-";
    return `
    <div class="ticket-card">
      <div class="ticket-poster-sm" style="background: ${t.color}">${t.poster ? `<img class="poster-img" src="${t.poster}" alt="">` : t.emoji}</div>
      <div class="ticket-info">
        <h4>${t.movieTitle}<span class="status-badge ${meta.badge}">${meta.label}</span></h4>
        <p style="font-size:0.85rem;"><strong>${t.customerName || "Tamu"}</strong> · ${t.ticketId}</p>
        <p>📅 ${t.showtime.date} · ⏰ ${t.showtime.time} WIB</p>
        <p>📍 ${t.showtime.cinema} · ${t.showtime.studio}</p>
        <p>Kursi: <strong>${t.seats.join(", ")}</strong></p>
        <p style="font-size:0.8rem; color:var(--text-muted);">Bayar via ${methodLabel}</p>
        <button class="btn btn-outline btn-sm" onclick="openTicket(${t.id})" ${t.status === "rejected" ? "disabled" : ""}>🎟 Lihat E-Tiket</button>
        <p style="margin-top:4px; color:var(--red); font-weight:600;">Rp ${Number(t.total).toLocaleString("id-ID")}</p>
      </div>
    </div>`;
  }).join("");
}

function updatePayPanel() {
  const bri = document.querySelector('input[name="payment"]:checked').value;
  document.getElementById("panel-qris").hidden = !["gopay", "ovo", "dana"].includes(bri);
  document.getElementById("panel-bri").hidden = bri !== "bri";
}

async function openTicket(id) {
  try {
    // Fetch again so the status shown to staff is the latest one
    const t = (await api("/api/my-tickets")).tickets.find(x => x.id === id);
    if (!t || t.status === "rejected") { toast("Tiket ini tidak berlaku."); return renderTickets(); }
    renderETicket(t, "ticket-modal-body");
    document.getElementById("ticket-modal").style.display = "flex";
    document.body.classList.add("ticket-open");
  } catch (err) { toast(err.message); }
}

function closeTicket() {
  document.getElementById("ticket-modal").style.display = "none";
  document.body.classList.remove("ticket-open");
}

// ===== Init =====
document.addEventListener("DOMContentLoaded", async () => {
  try {
    const me = await api("/api/me");
    currentUser = me.user;
  } catch (e) {
    currentUser = null;
  }
  updateAuthUI();

  // Pratinjau gambar bukti sebelum diunggah
  const fileInput = document.getElementById("payment-proof");
  if (fileInput) {
    fileInput.addEventListener("change", e => {
      const file = e.target.files[0];
      const preview = document.getElementById("proof-preview");
      if (!preview) return;
      if (!file) { preview.style.display = "none"; preview.src = ""; return; }
      if (!file.type.startsWith("image/") || file.size > 2 * 1024 * 1024) {
        toast("Bukti harus berupa gambar berukuran maksimal 2 MB.");
        fileInput.value = ""; preview.style.display = "none";
        document.getElementById("proof-remove").hidden = true;
        return;
      }
      document.getElementById("proof-remove").hidden = false;
      preview.src = URL.createObjectURL(file);
      preview.style.display = "block";
    });
  }

  document.getElementById("proof-remove").onclick = e => {
    fileInput.value = "";
    document.getElementById("proof-preview").style.display = "none";
    e.target.hidden = true;
  };
  document.getElementById("payment-methods").addEventListener("change", updatePayPanel);
  await loadMovies();
});

async function loadMovies() {
  const grid = document.getElementById("movies-grid");
  grid.innerHTML = '<div class="skeleton"></div>'.repeat(4);
  try {
    MOVIES = (await api("/api/movies")).movies;
    renderMovies();
  } catch (err) {
    grid.innerHTML = '<div class="empty-msg">🎬 Film belum bisa dimuat.<br><button class="btn btn-primary" onclick="loadMovies()">Muat Ulang</button></div>';
  }
}
