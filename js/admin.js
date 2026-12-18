/* Modul Admin & Super Admin — dimuat saat membuka #/admin.
   Aturan: semua data ditampilkan lewat textContent / el() (anti-XSS), tidak ada innerHTML dengan data.
   Hak akses selalu diperiksa ulang di server; tampilan di sini hanya menyesuaikan menu. */
(function () {
  'use strict';

  var SA = window.SA;
  var el = SA.el, rupiah = SA.rupiah, toast = SA.toast, tglIndo = SA.tglIndo;
  var KUNCI_SESI = 'sa_sesi';
  var IDLE_MS = 30 * 60 * 1000;     // keluar otomatis bila tidak aktif 30 menit
  var sesi = null;
  var idleTimer = null;

  var TAB_ADMIN = [['ringkasan', 'Ringkasan'], ['pesanan', 'Pesanan'], ['tarif', 'Tarif'], ['tata', 'Tata Cara'], ['laporan', 'Laporan']];
  var TAB_SUPER = [['admin', 'Admin'], ['tampilan', 'Tampilan'], ['pengaturan', 'Pengaturan'], ['keamanan', 'Keamanan']];
  var WARNA_AWAL = { primary: '#ff5a33', accent: '#ffc93c', charcoal: '#2e2c29', ivory: '#f8f8f6', kuning: '#ffd95c', ungu: '#d9bbfd', biru: '#bfe6fb' };
  var LABEL_WARNA = { primary: 'Tombol utama', accent: 'Aksen menu', charcoal: 'Menu samping (gelap)', ivory: 'Latar halaman', kuning: 'Kartu kuning', ungu: 'Kartu ungu', biru: 'Kartu biru' };
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  // ---------- Sesi ----------
  function bacaSesi() {
    try {
      var s = JSON.parse(sessionStorage.getItem(KUNCI_SESI) || 'null');
      if (s && s.token && s.me && s.me.exp > Date.now()) return s;
    } catch (e) { /* abaikan */ }
    return null;
  }
  function simpanSesi(s) {
    sesi = s;
    try { sessionStorage.setItem(KUNCI_SESI, JSON.stringify(s)); } catch (e) { /* abaikan */ }
    resetIdle();
  }
  function keluar(pesan) {
    sesi = null;
    clearTimeout(idleTimer);
    try { sessionStorage.removeItem(KUNCI_SESI); } catch (e) { /* abaikan */ }
    if (pesan) toast(pesan, 'info');
    if (/^#\/admin/.test(location.hash)) render({});
  }
  function resetIdle() {
    clearTimeout(idleTimer);
    if (!sesi) return;
    idleTimer = setTimeout(function () { keluar('Anda keluar otomatis karena tidak aktif.'); }, IDLE_MS);
  }
  ['click', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, resetIdle, { passive: true }); });

  async function call(action, data) {
    var r = await SA.postAuth(action, data || {}, sesi && sesi.token);
    if (!r.ok && r.error && r.error.code === 'AUTH') keluar('Sesi berakhir. Silakan masuk lagi.');
    return r;
  }

  // ---------- Utilitas tampilan ----------
  function svgEl(tag, attrs, teks) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (teks !== undefined) n.textContent = teks;
    return n;
  }
  function galat(box, r) { box.replaceChildren(el('p', { class: 'err' }, (r.error && r.error.message) || 'Terjadi kendala.')); }
  function pill(status) {
    return el('span', { class: 'status-pill status-' + String(status).toLowerCase() }, status);
  }
  function labelBulan(b) { var p = String(b).split('-'); return (BLN[Number(p[1]) - 1] || p[1]) + ' ' + String(p[0]).slice(2); }
  function peranTeks(p) { return p === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'; }
  function waLabel(s) {
    return { Terkirim: 'WA terkirim', Antri: 'WA antre', Gagal: 'WA gagal', TIDAK_AKTIF: 'WA nonaktif' }[s] || '—';
  }

  function field(label, kontrol, id) {
    return el('div', { class: 'field' }, el('label', { for: kontrol.id || undefined }, label), kontrol, el('p', { class: 'err', id: 'e-' + id }));
  }
  function tampilErr(map, awalan) {
    Object.keys(map || {}).forEach(function (k) {
      var n = document.getElementById('e-' + awalan + '-' + k);
      if (!n) return;
      n.textContent = map[k];
      setTimeout(function () { if (n.textContent === map[k]) n.textContent = ''; }, 5000);
    });
  }
  function opsi(nilai, teks) { return el('option', { value: nilai }, teks === undefined ? nilai : teks); }

  // Dua langkah untuk tindakan penting: klik pertama meminta konfirmasi, klik kedua menjalankan
  function dua(tombol, teksKonfirmasi, aksi) {
    var asli = tombol.textContent, siap = false, t;
    tombol.addEventListener('click', function () {
      if (!siap) {
        siap = true;
        tombol.textContent = teksKonfirmasi;
        t = setTimeout(function () { siap = false; tombol.textContent = asli; }, 4000);
        return;
      }
      clearTimeout(t); siap = false; tombol.textContent = asli;
      aksi();
    });
  }

  function modal(judul, isi) {
    var latar = el('div', { class: 'modal-latar' });
    function tutup() { document.removeEventListener('keydown', esc); latar.remove(); document.body.classList.remove('modal-buka'); }
    function esc(e) { if (e.key === 'Escape') tutup(); }
    var kartu = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': judul },
      el('div', { class: 'modal-head' }, el('h2', {}, judul),
        el('button', { class: 'ikon-btn', type: 'button', 'aria-label': 'Tutup', onclick: tutup }, '×')),
      isi);
    latar.addEventListener('mousedown', function (e) { if (e.target === latar) tutup(); });
    latar.appendChild(kartu);
    document.body.appendChild(latar);
    document.body.classList.add('modal-buka');
    document.addEventListener('keydown', esc);
    return { tutup: tutup };
  }

  function muatSkrip(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function barChart(data, nilai, label, fmt) {
    var W = 560, H = 230, pad = 24, bawah = 34, atas = 22;
    var maks = Math.max.apply(null, data.map(nilai).concat([1]));
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', 'aria-label': 'Grafik batang' });
    var lebar = (W - pad * 2) / Math.max(data.length, 1);
    svg.appendChild(svgEl('line', { x1: pad, y1: H - bawah, x2: W - pad, y2: H - bawah, class: 'chart-garis' }));
    data.forEach(function (x, i) {
      var h = Math.round((H - bawah - atas) * nilai(x) / maks);
      var bx = pad + i * lebar + lebar * 0.15, bw = lebar * 0.7;
      svg.appendChild(svgEl('rect', { x: bx, y: H - bawah - h, width: bw, height: Math.max(h, 1), rx: 6, class: 'chart-batang' }));
      svg.appendChild(svgEl('text', { x: bx + bw / 2, y: H - bawah - h - 6, 'text-anchor': 'middle', class: 'chart-nilai' }, fmt(nilai(x))));
      svg.appendChild(svgEl('text', { x: bx + bw / 2, y: H - 12, 'text-anchor': 'middle', class: 'chart-label' }, label(x)));
    });
    return svg;
  }

  function ringkasRupiah(n) {
    n = Number(n) || 0;
    if (n >= 1e6) return (Math.round(n / 1e5) / 10) + ' jt';
    if (n >= 1e3) return Math.round(n / 1e3) + ' rb';
    return String(n);
  }

  // ============================================================
  // LOGIN
  // ============================================================
  function renderLogin() {
    var L = SA.landing() || {};
    var gbox = el('div', { class: 'g-btn' });
    var info = L.google_client_id
      ? gbox
      : el('p', { class: 'catatan' }, 'Login Google belum diatur. Super Admin dapat masuk lewat akses darurat, lalu mengisi Client ID di menu Pengaturan.');

    var user = el('input', { id: 'dr-user', type: 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'data-lpignore': 'true', 'data-1p-ignore': 'true', maxlength: '40', placeholder: 'Nama pengguna' });
    // Kolom sandi dibuat sebagai teks yang disamarkan lewat CSS (bukan type=password), supaya Chrome tidak
    // menawarkan "strong password" / pengelola sandi. Browser tanpa dukungan itu memakai type=password biasa.
    var maskDidukung = !!(window.CSS && window.CSS.supports && window.CSS.supports('-webkit-text-security', 'disc'));
    var pass = el('input', { id: 'dr-pass', type: maskDidukung ? 'text' : 'password', class: maskDidukung ? 'sandi-mask' : undefined,
      autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'data-lpignore': 'true', 'data-1p-ignore': 'true',
      maxlength: '100', placeholder: 'Kata sandi' });
    var err = el('p', { class: 'err', id: 'e-dr-umum' });
    var tombol = el('button', { class: 'btn btn-dark', type: 'submit' }, 'Masuk darurat');
    var formDarurat = el('form', { class: 'form-darurat', novalidate: true, autocomplete: 'off' },
      el('div', { class: 'field' }, el('label', { for: 'dr-user' }, 'Nama pengguna'), user),
      el('div', { class: 'field' }, el('label', { for: 'dr-pass' }, 'Kata sandi'), pass),
      err, tombol);
    formDarurat.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      // Validasi: kedua kolom wajib diisi
      if (!user.value.trim() || !pass.value) {
        err.textContent = !user.value.trim() && !pass.value ? 'Nama pengguna dan kata sandi wajib diisi.'
          : (!user.value.trim() ? 'Nama pengguna wajib diisi.' : 'Kata sandi wajib diisi.');
        setTimeout(function () { err.textContent = ''; }, 5000);
        (!user.value.trim() ? user : pass).focus();
        return;
      }
      tombol.disabled = true; tombol.textContent = 'Memeriksa…';
      var r = await SA.post('adminLoginDarurat', { username: user.value, password: pass.value });
      tombol.disabled = false; tombol.textContent = 'Masuk darurat';
      pass.value = '';
      if (!r.ok) { err.textContent = r.error.message; setTimeout(function () { err.textContent = ''; }, 5000); return; }
      simpanSesi(r.data); render({});
    });

    SA.view.replaceChildren(
      el('section', { class: 'panel-white login' },
        el('h2', {}, 'Masuk dengan Google'),
        el('p', { class: 'muted kecil' }, 'Gunakan akun Google yang sudah didaftarkan sebagai admin.'),
        info,
        el('details', { class: 'darurat' }, el('summary', {}, 'Akses darurat (Super Admin)'), formDarurat)));

    if (L.google_client_id) pasangGoogle(L.google_client_id, gbox);
  }

  function pasangGoogle(clientId, gbox) {
    function siap() {
      window.google.accounts.id.initialize({
        client_id: clientId,
        auto_select: false,
        callback: async function (resp) {
          var r = await SA.post('adminLoginGoogle', { credential: resp.credential });
          if (!r.ok) { toast(r.error.message, 'error'); return; }
          simpanSesi(r.data); render({});
        }
      });
      window.google.accounts.id.renderButton(gbox, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'id', width: 280 });
    }
    if (window.google && window.google.accounts) { siap(); return; }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true; s.defer = true;
    s.onload = siap;
    s.onerror = function () { gbox.replaceChildren(el('p', { class: 'err' }, 'Layanan Google tidak bisa dimuat. Periksa koneksi.')); };
    document.head.appendChild(s);
  }

  // ============================================================
  // KERANGKA DASBOR
  // ============================================================
  function render(p) {
    sesi = bacaSesi();
    if (sesi) resetIdle();
    if (!sesi) { renderLogin(); return; }
    var superAdmin = sesi.me.peran === 'SUPER_ADMIN';
    var tab = p.t || 'ringkasan';
    var semua = TAB_ADMIN.concat(superAdmin ? TAB_SUPER : []);
    if (!semua.some(function (x) { return x[0] === tab; })) tab = 'ringkasan';

    var isi = el('div', { class: 'admin-isi' });
    var pilihMenu = el('select', { class: 'dropdown', id: 'menu-admin', 'aria-label': 'Menu admin' },
      semua.map(function (x) { return el('option', { value: x[0] }, x[1]); }));
    pilihMenu.value = tab;
    pilihMenu.addEventListener('change', function () { location.hash = '#/admin?t=' + pilihMenu.value; });
    var tabs = el('div', { class: 'bar-menu no-print' }, pilihMenu);
    SA.view.replaceChildren(
      el('div', { class: 'page-head no-print' },
        el('div', {}, el('h1', {}, 'Admin'),
          el('p', { class: 'muted' }, sesi.me.nama + ' · ' + peranTeks(sesi.me.peran))),
        el('button', { class: 'btn', type: 'button', onclick: function () { keluar('Anda sudah keluar.'); } }, 'Keluar')),
      tabs, isi);

    var peta = { ringkasan: pgRingkasan, pesanan: pgPesanan, tarif: pgTarif, tata: pgTata, laporan: pgLaporan,
                 admin: pgAdmin, tampilan: pgTampilan, pengaturan: pgPengaturan, keamanan: pgKeamanan };
    isi.replaceChildren(el('p', { class: 'muted' }, 'Memuat…'));
    peta[tab](isi, p);
  }

  // ============================================================
  // RINGKASAN
  // ============================================================
  function stat(judul, nilai, warna, href) {
    return el('a', { class: 'stat card ' + warna, href: href || '#/admin?t=pesanan' },
      el('span', { class: 'kecil' }, judul), el('strong', { class: 'stat-nilai' }, String(nilai)));
  }

  async function pgRingkasan(box) {
    var r = await call('admRingkasan');
    if (!r.ok) { galat(box, r); return; }
    var d = r.data;
    var daftarMenunggu = d.menunggu.length
      ? el('ul', { class: 'daftar-menunggu' }, d.menunggu.map(function (x) {
          return el('li', {},
            el('div', {}, el('strong', {}, x.nama), el('span', { class: 'muted kecil' }, x.instansi ? ' · ' + x.instansi : ''),
              el('br'), el('span', { class: 'kecil' }, tglIndo(x.tanggal) + ' · ' + x.fasilitas + ' · ' + x.sesi)),
            el('a', { class: 'btn btn-primary', href: '#/admin?t=pesanan&kode=' + encodeURIComponent(x.kode) }, 'Buka'));
        }))
      : el('p', { class: 'muted' }, 'Tidak ada pesanan yang menunggu persetujuan.');

    var kegiatan = d.perKegiatan.length
      ? barChart(d.perKegiatan, function (x) { return x.pesanan; }, function (x) { return x.kegiatan.slice(0, 11); }, String)
      : el('p', { class: 'muted' }, 'Belum ada pesanan disetujui.');

    box.replaceChildren(
      el('div', { class: 'stat-grid' },
        stat('Menunggu persetujuan', d.jumlah.Menunggu, 'card-yellow', '#/admin?t=pesanan&status=Menunggu'),
        stat('Disetujui', d.jumlah.Disetujui, 'card-blue', '#/admin?t=pesanan&status=Disetujui'),
        stat('Ditolak', d.jumlah.Ditolak, 'card-lilac', '#/admin?t=pesanan&status=Ditolak'),
        stat('Pendapatan bulan ini', rupiah(d.pendapatanBulan), 'card-yellow', '#/admin?t=laporan')),
      el('div', { class: 'row2' },
        el('section', { class: 'panel-white' }, el('h2', {}, 'Pendapatan 6 bulan'),
          barChart(d.perBulan, function (x) { return x.pendapatan; }, function (x) { return labelBulan(x.bulan); }, ringkasRupiah)),
        el('section', { class: 'panel-white' }, el('h2', {}, 'Disetujui per kegiatan'), kegiatan)),
      el('section', { class: 'panel-white', style: 'margin-top:20px' }, el('h2', {}, 'Menunggu persetujuan'), daftarMenunggu));
  }

  // ============================================================
  // PESANAN
  // ============================================================
  async function pgPesanan(box, p) {
    var f = { status: ['Menunggu', 'Disetujui', 'Ditolak'].indexOf(p.status) > -1 ? p.status : '', q: '' };
    var daftar = el('div', { class: 'tbl-wrap' });
    var cari = el('input', { type: 'search', maxlength: '40', placeholder: 'Cari kode, nama, instansi, tanggal', 'aria-label': 'Cari pesanan' });
    var pilihStatus = el('select', { class: 'dropdown', id: 'filter-status', 'aria-label': 'Filter status' },
      ['', 'Menunggu', 'Disetujui', 'Ditolak'].map(function (s) { return el('option', { value: s }, s || 'Semua'); }));
    pilihStatus.value = f.status;
    pilihStatus.addEventListener('change', function () { f.status = pilihStatus.value; muat(); });
    var timer;
    cari.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { f.q = cari.value.trim(); muat(); }, 350); });

    async function muat() {
      daftar.replaceChildren(el('p', { class: 'muted' }, 'Memuat…'));
      var r = await call('admPesanan', { status: f.status, q: f.q });
      if (!r.ok) { galat(daftar, r); return; }
      if (!r.data.rows.length) { daftar.replaceChildren(el('p', { class: 'muted' }, 'Tidak ada pesanan.')); return; }
      var baris = r.data.rows.map(function (x) {
        return el('tr', {},
          el('td', {}, el('strong', {}, x.kode)),
          el('td', {}, tglIndo(x.tanggal)),
          el('td', {}, x.fasilitas + ' · ' + x.kegiatan),
          el('td', {}, x.sesi),
          el('td', {}, x.nama, el('br'), el('span', { class: 'muted kecil' }, x.instansi)),
          el('td', {}, rupiah(x.harga)),
          el('td', {}, pill(x.status), el('br'), el('span', { class: 'muted kecil' }, waLabel(x.status === 'Menunggu' ? x.wa_konfirmasi : x.wa_keputusan))),
          el('td', {}, el('button', { class: 'btn', type: 'button', onclick: function () { bukaDetail(x.kode, muat); } }, 'Buka')));
      });
      var catatan = r.data.total > r.data.rows.length ? el('p', { class: 'muted kecil' }, 'Menampilkan ' + r.data.rows.length + ' dari ' + r.data.total + ' pesanan. Persempit dengan pencarian.') : '';
      daftar.replaceChildren(
        el('table', { class: 'tbl' },
          el('thead', {}, el('tr', {}, ['Kode', 'Tanggal', 'Fasilitas', 'Sesi', 'Pemesan', 'Harga', 'Status', ''].map(function (h) { return el('th', {}, h); }))),
          el('tbody', {}, baris)),
        catatan);
    }

    box.replaceChildren(el('div', { class: 'bar-alat' }, pilihStatus, cari), daftar);
    await muat();
    if (p.kode) bukaDetail(p.kode, muat);
  }

  async function bukaDetail(kode, setelah) {
    var r = await call('admDetail', { kode: kode });
    if (!r.ok) { toast(r.error.message, 'error'); return; }
    var d = r.data;
    var m;
    function baris(a, b) { return [el('dt', {}, a), el('dd', {}, b)]; }
    var info = el('dl', { class: 'daftar-info' });
    [].concat(
      baris('Kode', d.kode), baris('Status', pill(d.status)), baris('Tanggal', tglIndo(d.tanggal)),
      baris('Fasilitas', d.fasilitas + ' · ' + d.kegiatan), baris('Sesi', d.sesi + ' (' + d.jam + ')'),
      baris('Harga', rupiah(d.harga)), baris('Pemesan', d.nama), baris('Instansi', d.instansi || '-'),
      baris('No HP / WA', d.no_wa), baris('Dibuat', d.dibuat),
      d.status !== 'Menunggu' ? baris('Diputuskan', (d.oleh || '-') + ' · ' + (d.waktu_keputusan || '-')) : [],
      d.status === 'Ditolak' ? baris('Alasan', d.alasan || '-') : []
    ).forEach(function (n) { info.appendChild(n); });

    var wadahSurat = el('div', { class: 'surat-wadah' });
    var tSurat = el('button', { class: 'btn', type: 'button' }, 'Lihat surat');
    tSurat.addEventListener('click', function () { tampilSurat(d.kode, wadahSurat, tSurat); });

    var blokWA = el('div', { class: 'blok-wa' },
      el('p', { class: 'kecil muted' }, 'Notifikasi WhatsApp — konfirmasi: ' + waLabel(d.wa_konfirmasi) + (d.status !== 'Menunggu' ? ' · keputusan: ' + waLabel(d.wa_keputusan) : '')));
    function tombolUlang(jenis, teks) {
      var t = el('button', { class: 'btn', type: 'button' }, teks);
      t.addEventListener('click', async function () {
        t.disabled = true;
        var x = await call('admKirimUlangWA', { kode: d.kode, jenis: jenis });
        t.disabled = false;
        if (x.ok) toast('Pesan masuk antrean WhatsApp.', 'ok'); else toast(x.error.message, 'error');
      });
      return t;
    }
    if (['Terkirim', 'Antri'].indexOf(d.wa_konfirmasi) < 0) blokWA.appendChild(tombolUlang('konfirmasi', 'Kirim ulang konfirmasi'));
    if (d.status !== 'Menunggu' && ['Terkirim', 'Antri'].indexOf(d.wa_keputusan) < 0) blokWA.appendChild(tombolUlang('keputusan', 'Kirim ulang keputusan'));

    var aksi = el('div', {});
    if (d.status === 'Menunggu') {
      var alasan = el('textarea', { rows: '3', maxlength: '200', id: 'alasan', placeholder: 'Alasan penolakan (wajib, minimal 5 karakter)', 'aria-label': 'Alasan penolakan' });
      var setuju = el('button', { class: 'btn btn-primary', type: 'button' }, 'Setujui');
      var tolak = el('button', { class: 'btn', type: 'button' }, 'Tolak pesanan');
      async function putuskan(keputusan) {
        setuju.disabled = true; tolak.disabled = true;
        var x = await call('admKeputusan', { kode: d.kode, keputusan: keputusan, alasan: alasan.value });
        setuju.disabled = false; tolak.disabled = false;
        if (!x.ok) {
          if (x.error.fields) tampilErr(x.error.fields, 'kp');
          toast(x.error.message, 'error');
          return;
        }
        toast('Pesanan ' + keputusan.toLowerCase() + '.', 'ok');
        SA.segarkan();
        m.tutup();
        if (setelah) setelah();
      }
      dua(setuju, 'Yakin setujui?', function () { putuskan('Disetujui'); });
      dua(tolak, 'Yakin tolak?', function () { putuskan('Ditolak'); });
      aksi = el('div', { class: 'aksi' },
        el('div', { class: 'field' }, el('label', { for: 'alasan' }, 'Alasan penolakan'), alasan, el('p', { class: 'err', id: 'e-kp-alasan' })),
        el('div', { class: 'aksi-tombol' }, setuju, tolak));
    }

    m = modal('Pesanan ' + d.kode, el('div', {}, info,
      d.ada_surat ? el('div', { class: 'blok' }, tSurat, wadahSurat) : el('p', { class: 'muted kecil' }, 'Surat tidak tersedia (mungkin sudah dibersihkan sesuai masa simpan).'),
      blokWA, aksi));
  }

  async function tampilSurat(kode, wadah, tombol) {
    tombol.disabled = true; tombol.textContent = 'Memuat…';
    var r = await call('admSurat', { kode: kode });
    tombol.disabled = false; tombol.textContent = 'Lihat surat';
    if (!r.ok) { toast(r.error.message, 'error'); return; }
    var bin = atob(r.data.b64), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([arr], { type: r.data.mime }));
    setTimeout(function () { URL.revokeObjectURL(url); }, 5 * 60 * 1000);
    if (/^image\/(jpeg|png)$/.test(r.data.mime)) wadah.replaceChildren(el('img', { class: 'surat-img', src: url, alt: 'Surat permohonan' }));
    else wadah.replaceChildren(el('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, 'Buka surat (PDF)'));
  }

  // ============================================================
  // TARIF & PAKET
  // ============================================================
  async function pgTarif(box) {
    async function muat() {
      var r = await call('admTarifList');
      if (!r.ok) { galat(box, r); return; }
      var rows = r.data.rows;
      var tambah = el('button', { class: 'btn btn-primary', type: 'button', onclick: function () { formTarif(null, rows, muat); } }, 'Tambah tarif / paket');
      var baris = rows.map(function (t) {
        return el('tr', { class: t.aktif === 'YA' && t.harga > 0 ? '' : 'nonaktif' },
          el('td', {}, t.id), el('td', {}, t.fasilitas), el('td', {}, t.kegiatan), el('td', {}, t.sesi),
          el('td', {}, t.jam_mulai + '–' + t.jam_selesai), el('td', {}, rupiah(t.harga) + ' ' + t.satuan),
          el('td', {}, t.aktif === 'YA' ? (t.harga > 0 ? 'Aktif' : 'Harga 0 (belum bisa dipesan)') : 'Nonaktif'),
          el('td', {}, el('button', { class: 'btn', type: 'button', onclick: function () { formTarif(t, rows, muat); } }, 'Ubah')));
      });
      box.replaceChildren(
        el('div', { class: 'bar-alat' }, el('p', { class: 'muted kecil' }, 'Sesi dengan harga 0 atau nonaktif tidak tampil dan tidak bisa dipesan. Perkawinan memakai paket per hari dan ikut mengunci Halaman.'), tambah),
        el('div', { class: 'tbl-wrap' }, el('table', { class: 'tbl' },
          el('thead', {}, el('tr', {}, ['ID', 'Fasilitas', 'Kegiatan', 'Sesi', 'Jam', 'Harga', 'Status', ''].map(function (h) { return el('th', {}, h); }))),
          el('tbody', {}, baris))));
    }
    await muat();
  }

  function formTarif(t, rows, setelah) {
    var baru = !t;
    t = t || { fasilitas: 'Aula', kegiatan: '', sesi: '', jam_mulai: '08:00', jam_selesai: '13:00', harga: 0, satuan: 'per sesi', aktif: 'YA' };
    var kegiatanAda = [];
    rows.forEach(function (x) { if (x.fasilitas === 'Aula' && kegiatanAda.indexOf(x.kegiatan) < 0) kegiatanAda.push(x.kegiatan); });
    var fas = el('select', { id: 'tf-fas' }, [opsi('Aula'), opsi('Halaman')]); fas.value = t.fasilitas;
    var keg = el('input', { id: 'tf-keg', type: 'text', maxlength: '40', list: 'tf-daftar', value: t.kegiatan, placeholder: 'Contoh: Rapat/Seminar' });
    var dl = el('datalist', { id: 'tf-daftar' }, kegiatanAda.map(function (k) { return opsi(k); }));
    var ses = el('input', { id: 'tf-ses', type: 'text', maxlength: '30', value: t.sesi, placeholder: 'Contoh: 08.00-13.00 atau Sehari penuh' });
    var jm = el('input', { id: 'tf-jm', type: 'text', maxlength: '5', value: t.jam_mulai, placeholder: '08:00' });
    var js = el('input', { id: 'tf-js', type: 'text', maxlength: '5', value: t.jam_selesai, placeholder: '13:00 (24:00 = tengah malam)' });
    var har = el('input', { id: 'tf-har', type: 'number', min: '0', step: '1000', inputmode: 'numeric', value: String(t.harga) });
    var sat = el('select', { id: 'tf-sat' }, [opsi('per sesi'), opsi('per hari')]); sat.value = t.satuan;
    var akt = el('select', { id: 'tf-akt' }, [opsi('YA', 'Aktif'), opsi('TIDAK', 'Nonaktif')]); akt.value = t.aktif;
    var simpan = el('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Simpan');
    var form = el('form', { novalidate: true, class: 'form-modal' },
      el('div', { class: 'grid-form' },
        field('Fasilitas', fas, 'tf-fasilitas'), el('div', {}, field('Jenis kegiatan', keg, 'tf-kegiatan'), dl),
        field('Nama sesi / paket', ses, 'tf-sesi'), field('Satuan', sat, 'tf-satuan'),
        field('Jam mulai', jm, 'tf-jam_mulai'), field('Jam selesai', js, 'tf-jam_selesai'),
        field('Harga (Rp)', har, 'tf-harga'), field('Status', akt, 'tf-aktif')),
      simpan);
    var m = modal(baru ? 'Tambah tarif / paket' : 'Ubah ' + t.id, form);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      simpan.disabled = true;
      var r = await call('admTarifSimpan', { id: baru ? '' : t.id, fasilitas: fas.value, kegiatan: keg.value, sesi: ses.value,
        jam_mulai: jm.value.trim(), jam_selesai: js.value.trim(), harga: Number(har.value), satuan: sat.value, aktif: akt.value });
      simpan.disabled = false;
      if (!r.ok) { if (r.error.fields) tampilErr(r.error.fields, 'tf'); toast(r.error.message, 'error'); return; }
      toast('Tarif disimpan.', 'ok');
      SA.segarkan(); m.tutup(); setelah();
    });
  }

  // ============================================================
  // TATA CARA
  // ============================================================
  async function pgTata(box) {
    var r = await call('admTataCaraGet');
    if (!r.ok) { galat(box, r); return; }
    var langkah = el('textarea', { id: 'tc-langkah', rows: '9', maxlength: '3200', 'aria-label': 'Langkah tata cara' });
    langkah.value = r.data.tata_cara.join('\n');
    var catatan = el('input', { id: 'tc-catatan', type: 'text', maxlength: '300', value: r.data.catatan });
    var simpan = el('button', { class: 'btn btn-primary', type: 'submit' }, 'Simpan tata cara');
    var form = el('form', { class: 'panel-white', novalidate: true },
      el('h2', {}, 'Tata cara menyewa'),
      el('p', { class: 'muted kecil' }, 'Tampil di beranda. Tulis satu langkah per baris (maksimal 15 langkah).'),
      field('Langkah', langkah, 'tc-tata_cara'), field('Catatan di bawah tata cara', catatan, 'tc-catatan'), simpan);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      simpan.disabled = true;
      var x = await call('admTataCaraSimpan', { tata_cara: langkah.value.split('\n'), catatan: catatan.value });
      simpan.disabled = false;
      if (!x.ok) { if (x.error.fields) tampilErr(x.error.fields, 'tc'); toast(x.error.message, 'error'); return; }
      toast('Tata cara disimpan.', 'ok');
      SA.segarkan(); SA.muatUlang();
    });
    box.replaceChildren(form);
  }

  // ============================================================
  // LAPORAN (grafik, Excel .xlsx, PDF lewat cetak)
  // ============================================================
  async function pgLaporan(box) {
    var skrg = new Date(), y = skrg.getFullYear(), mth = String(skrg.getMonth() + 1).padStart(2, '0');
    var akhir = new Date(y, skrg.getMonth() + 1, 0).getDate();
    var dari = el('input', { type: 'date', id: 'lp-dari', value: y + '-' + mth + '-01' });
    var sampai = el('input', { type: 'date', id: 'lp-sampai', value: y + '-' + mth + '-' + String(akhir).padStart(2, '0') });
    var tampil = el('button', { class: 'btn btn-primary', type: 'button' }, 'Tampilkan');
    var hasil = el('div', { class: 'cetak-area' });
    var data = null;

    function unduhExcel() {
      muatSkrip('js/xlsx.js').then(function () {
        var rows = [['Tanggal acara', 'Nama', 'Instansi', 'No HP', 'Fasilitas', 'Kegiatan', 'Sesi', 'Harga']];
        data.rows.forEach(function (x) { rows.push([x.tanggal, x.nama, x.instansi || '', x.no_wa, x.fasilitas, x.kegiatan, x.sesi, x.harga]); });
        var blob = window.SAXlsx.buat(rows, 'Laporan');
        var a = el('a', { href: URL.createObjectURL(blob), download: 'laporan-sewa-aula-' + data.dari + '-sd-' + data.sampai + '.xlsx' });
        document.body.appendChild(a); a.click(); a.remove();
      }).catch(function () { toast('Gagal menyiapkan berkas Excel.', 'error'); });
    }
    function cetak() {
      document.body.classList.add('cetak');
      var selesai = function () { document.body.classList.remove('cetak'); window.removeEventListener('afterprint', selesai); };
      window.addEventListener('afterprint', selesai);
      window.print();
    }

    async function muat() {
      tampil.disabled = true;
      hasil.replaceChildren(el('p', { class: 'muted' }, 'Memuat…'));
      var r = await call('admLaporan', { dari: dari.value, sampai: sampai.value });
      tampil.disabled = false;
      if (!r.ok) { galat(hasil, r); return; }
      data = r.data;
      var baris = data.rows.slice(0, 100).map(function (x) {
        return el('tr', {}, el('td', {}, x.kode), el('td', {}, tglIndo(x.tanggal)), el('td', {}, x.fasilitas + ' · ' + x.kegiatan),
          el('td', {}, x.sesi), el('td', {}, x.nama), el('td', {}, rupiah(x.harga)), el('td', {}, x.status));
      });
      hasil.replaceChildren(
        el('h2', { class: 'judul-cetak' }, 'Laporan Sewa — ' + tglIndo(data.dari) + ' s/d ' + tglIndo(data.sampai)),
        el('div', { class: 'stat-grid' },
          stat('Disetujui', data.jumlah.Disetujui, 'card-blue'), stat('Menunggu', data.jumlah.Menunggu, 'card-yellow'),
          stat('Ditolak', data.jumlah.Ditolak, 'card-lilac'), stat('Pendapatan', rupiah(data.pendapatan), 'card-yellow')),
        el('div', { class: 'row2' },
          el('section', { class: 'panel-white' }, el('h3', {}, 'Pendapatan per bulan'),
            data.perBulan.length ? barChart(data.perBulan, function (x) { return x.pendapatan; }, function (x) { return labelBulan(x.bulan); }, ringkasRupiah) : el('p', { class: 'muted' }, 'Tidak ada data.')),
          el('section', { class: 'panel-white' }, el('h3', {}, 'Pesanan disetujui per kegiatan'),
            data.perKegiatan.length ? barChart(data.perKegiatan, function (x) { return x.pesanan; }, function (x) { return x.kegiatan.slice(0, 11); }, String) : el('p', { class: 'muted' }, 'Tidak ada data.'))),
        el('div', { class: 'tbl-wrap', style: 'margin-top:20px' }, el('table', { class: 'tbl' },
          el('thead', {}, el('tr', {}, ['Kode', 'Tanggal', 'Fasilitas', 'Sesi', 'Pemesan', 'Harga', 'Status'].map(function (h) { return el('th', {}, h); }))),
          el('tbody', {}, baris))),
        data.rows.length > 100 ? el('p', { class: 'muted kecil' }, 'Tabel menampilkan 100 baris pertama. Berkas Excel memuat semua ' + data.rows.length + ' baris.') : '');
    }
    tampil.addEventListener('click', muat);
    box.replaceChildren(
      el('div', { class: 'bar-alat no-print' },
        field('Dari', dari, 'lp-dari'), field('Sampai', sampai, 'lp-sampai'), tampil,
        el('button', { class: 'btn', type: 'button', onclick: function () { if (data) unduhExcel(); else toast('Tampilkan laporan dulu.', 'info'); } }, 'Unduh Excel (.xlsx)'),
        el('button', { class: 'btn', type: 'button', onclick: function () { if (data) cetak(); else toast('Tampilkan laporan dulu.', 'info'); } }, 'Cetak / Simpan PDF')),
      hasil);
    await muat();
  }

  // ============================================================
  // SUPER ADMIN: DAFTAR ADMIN
  // ============================================================
  async function pgAdmin(box) {
    async function muat() {
      var r = await call('sAdminList');
      if (!r.ok) { galat(box, r); return; }
      var email = el('input', { id: 'ad-email', type: 'email', maxlength: '120', placeholder: 'nama@gmail.com', autocomplete: 'off' });
      var nama = el('input', { id: 'ad-nama', type: 'text', maxlength: '60', placeholder: 'Nama lengkap' });
      var peran = el('select', { id: 'ad-peran' }, [opsi('ADMIN', 'Admin'), opsi('SUPER_ADMIN', 'Super Admin')]);
      var simpan = el('button', { class: 'btn btn-primary', type: 'submit' }, 'Tambah / perbarui admin');
      var form = el('form', { class: 'panel-white', novalidate: true },
        el('h2', {}, 'Tambah admin'),
        el('p', { class: 'muted kecil' }, 'Email harus akun Google yang akan dipakai untuk masuk.'),
        el('div', { class: 'grid-form' }, field('Email Google', email, 'ad-email'), field('Nama', nama, 'ad-nama'), field('Peran', peran, 'ad-peran')), simpan);
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        simpan.disabled = true;
        var x = await call('sAdminSimpan', { email: email.value, nama: nama.value, peran: peran.value, aktif: 'YA' });
        simpan.disabled = false;
        if (!x.ok) { if (x.error.fields) tampilErr(x.error.fields, 'ad'); toast(x.error.message, 'error'); return; }
        toast('Admin disimpan.', 'ok'); muat();
      });
      var baris = r.data.rows.map(function (a) {
        var ubah = el('button', { class: 'btn', type: 'button' }, a.aktif === 'YA' ? 'Nonaktifkan' : 'Aktifkan');
        ubah.addEventListener('click', async function () {
          var x = await call('sAdminSimpan', { email: a.email, nama: a.nama, peran: a.peran, aktif: a.aktif === 'YA' ? 'TIDAK' : 'YA' });
          if (!x.ok) toast(x.error.message, 'error'); else muat();
        });
        var hapus = el('button', { class: 'btn', type: 'button' }, 'Hapus');
        dua(hapus, 'Yakin hapus?', async function () {
          var x = await call('sAdminHapus', { email: a.email });
          if (!x.ok) toast(x.error.message, 'error'); else { toast('Admin dihapus.', 'ok'); muat(); }
        });
        return el('tr', { class: a.aktif === 'YA' ? '' : 'nonaktif' }, el('td', {}, a.email), el('td', {}, a.nama), el('td', {}, peranTeks(a.peran)),
          el('td', {}, a.aktif === 'YA' ? 'Aktif' : 'Nonaktif'), el('td', {}, el('div', { class: 'aksi-tombol' }, ubah, hapus)));
      });
      box.replaceChildren(form,
        el('div', { class: 'tbl-wrap', style: 'margin-top:20px' }, r.data.rows.length
          ? el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, ['Email', 'Nama', 'Peran', 'Status', ''].map(function (h) { return el('th', {}, h); }))), el('tbody', {}, baris))
          : el('p', { class: 'muted' }, 'Belum ada admin terdaftar di sheet. Email Super Admin yang diatur di Script Properties tetap bisa masuk.')));
    }
    await muat();
  }

  // ============================================================
  // SUPER ADMIN: TAMPILAN (warna + logo)
  // ============================================================
  function siapkanLogo(file) { return siapkanGambar(file, [192, 160, 128, 96, 64], 44000, 'Logo'); }

  function siapkanGambar(file, ukuran, batas, nama) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        for (var i = 0; i < ukuran.length; i++) {
          var s = Math.min(1, ukuran[i] / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          var g = c.getContext('2d');
          g.drawImage(img, 0, 0, w, h);
          var uri = c.toDataURL('image/png');
          if (uri.length <= batas) { resolve(uri); return; }
          g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);   // latar putih untuk JPEG
          var kualitas = [0.85, 0.7, 0.55];
          for (var q = 0; q < kualitas.length; q++) {
            uri = c.toDataURL('image/jpeg', kualitas[q]);
            if (uri.length <= batas) { resolve(uri); return; }
          }
        }
        reject(new Error(nama + ' terlalu rumit untuk diperkecil. Gunakan gambar yang lebih sederhana.'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Gambar tidak bisa dibaca.')); };
      img.src = url;
    });
  }

  async function pgTampilan(box) {
    var r = await call('sPengaturanGet');
    if (!r.ok) { galat(box, r); return; }
    var tema = r.data.pengaturan.tema || {};
    var input = {};
    var grid = el('div', { class: 'warna-grid' }, Object.keys(WARNA_AWAL).map(function (k) {
      input[k] = el('input', { type: 'color', id: 'wr-' + k, value: tema[k] || WARNA_AWAL[k], 'aria-label': LABEL_WARNA[k] });
      return el('label', { class: 'warna-item', for: 'wr-' + k }, input[k], el('span', {}, LABEL_WARNA[k]));
    }));
    var simpanW = el('button', { class: 'btn btn-primary', type: 'button' }, 'Simpan warna');
    var resetW = el('button', { class: 'btn', type: 'button' }, 'Kembalikan warna awal');
    simpanW.addEventListener('click', async function () {
      var t = {}; Object.keys(input).forEach(function (k) { t[k] = input[k].value; });
      simpanW.disabled = true;
      var x = await call('sTemaSimpan', { tema: t });
      simpanW.disabled = false;
      if (!x.ok) { toast(x.error.message, 'error'); return; }
      toast('Warna disimpan.', 'ok'); SA.segarkan(); SA.muatUlang();
    });
    dua(resetW, 'Yakin kembalikan?', async function () {
      var x = await call('sTemaSimpan', { reset: true });
      if (!x.ok) { toast(x.error.message, 'error'); return; }
      toast('Warna dikembalikan.', 'ok'); SA.segarkan(); await SA.muatUlang(); render({ t: 'tampilan' });
    });

    // Logo
    var pratinjau = el('div', { class: 'logo-pratinjau' });
    var file = el('input', { type: 'file', id: 'lg-file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Pilih berkas logo' });
    var simpanL = el('button', { class: 'btn btn-primary', type: 'button', disabled: true }, 'Simpan logo');
    var hapusL = el('button', { class: 'btn', type: 'button' }, 'Hapus logo');
    var uriBaru = '';
    function gambarPratinjau(uri) {
      pratinjau.replaceChildren(uri ? el('img', { src: uri, alt: 'Pratinjau logo' }) : el('span', { class: 'muted kecil' }, 'Belum ada logo. Huruf inisial dipakai.'));
    }
    gambarPratinjau(r.data.pengaturan.logo);
    file.addEventListener('change', async function () {
      uriBaru = ''; simpanL.disabled = true;
      var f = file.files && file.files[0];
      if (!f) return;
      if (['image/png', 'image/jpeg', 'image/webp'].indexOf(f.type) < 0) { toast('Logo harus PNG, JPG, atau WebP.', 'error'); return; }
      if (f.size > 10 * 1024 * 1024) { toast('Ukuran berkas terlalu besar.', 'error'); return; }
      try { uriBaru = await siapkanLogo(f); gambarPratinjau(uriBaru); simpanL.disabled = false; }
      catch (e) { toast(e.message, 'error'); }
    });
    simpanL.addEventListener('click', async function () {
      if (!uriBaru) return;
      simpanL.disabled = true;
      var x = await call('sLogoSimpan', { data_uri: uriBaru });
      if (!x.ok) { simpanL.disabled = false; toast(x.error.message, 'error'); return; }
      toast('Logo disimpan.', 'ok'); SA.segarkan(); SA.muatUlang();
    });
    dua(hapusL, 'Yakin hapus?', async function () {
      var x = await call('sLogoSimpan', { hapus: true });
      if (!x.ok) { toast(x.error.message, 'error'); return; }
      toast('Logo dihapus.', 'ok'); SA.segarkan(); await SA.muatUlang(); gambarPratinjau('');
    });

    // Ikon situs (tab browser)
    var pratinjauIkon = el('div', { class: 'logo-pratinjau' });
    var fileIkon = el('input', { type: 'file', id: 'ik-file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Pilih berkas ikon situs' });
    var simpanI = el('button', { class: 'btn btn-primary', type: 'button', disabled: true }, 'Simpan ikon');
    var hapusI = el('button', { class: 'btn', type: 'button' }, 'Hapus ikon');
    var uriIkon = '';
    function gambarIkon(uri) {
      pratinjauIkon.replaceChildren(uri ? el('img', { src: uri, alt: 'Pratinjau ikon situs' }) : el('span', { class: 'muted kecil' }, 'Belum ada ikon. Ikon bawaan dipakai.'));
    }
    gambarIkon(r.data.pengaturan.ikon_situs);
    fileIkon.addEventListener('change', async function () {
      uriIkon = ''; simpanI.disabled = true;
      var f = fileIkon.files && fileIkon.files[0];
      if (!f) return;
      if (['image/png', 'image/jpeg', 'image/webp'].indexOf(f.type) < 0) { toast('Ikon harus PNG, JPG, atau WebP.', 'error'); return; }
      if (f.size > 10 * 1024 * 1024) { toast('Ukuran berkas terlalu besar.', 'error'); return; }
      try { uriIkon = await siapkanGambar(f, [96, 64, 48, 32], 11500, 'Ikon'); gambarIkon(uriIkon); simpanI.disabled = false; }
      catch (e) { toast(e.message, 'error'); }
    });
    simpanI.addEventListener('click', async function () {
      if (!uriIkon) return;
      simpanI.disabled = true;
      var x = await call('sIkonSimpan', { data_uri: uriIkon });
      if (!x.ok) { simpanI.disabled = false; toast(x.error.message, 'error'); return; }
      toast('Ikon situs disimpan.', 'ok'); SA.segarkan(); SA.muatUlang();
    });
    dua(hapusI, 'Yakin hapus?', async function () {
      var x = await call('sIkonSimpan', { hapus: true });
      if (!x.ok) { toast(x.error.message, 'error'); return; }
      toast('Ikon situs dihapus.', 'ok'); SA.segarkan(); await SA.muatUlang(); gambarIkon('');
    });

    box.replaceChildren(
      el('section', { class: 'panel-white' }, el('h2', {}, 'Logo'),
        el('p', { class: 'muted kecil' }, 'Gambar otomatis diperkecil agar ringan. Tampil di menu samping.'),
        pratinjau, el('div', { class: 'field' }, file), el('div', { class: 'aksi-tombol' }, simpanL, hapusL)),
      el('section', { class: 'panel-white', style: 'margin-top:20px' }, el('h2', {}, 'Ikon situs'),
        el('p', { class: 'muted kecil' }, 'Gambar kecil di tab browser. Otomatis diperkecil. Ikon aplikasi yang sudah dipasang di layar utama memakai berkas di repository dan tidak ikut berubah.'),
        pratinjauIkon, el('div', { class: 'field' }, fileIkon), el('div', { class: 'aksi-tombol' }, simpanI, hapusI)),
      el('section', { class: 'panel-white', style: 'margin-top:20px' }, el('h2', {}, 'Warna'),
        el('p', { class: 'muted kecil' }, 'Berlaku untuk seluruh situs, termasuk dasbor ini.'),
        grid, el('div', { class: 'aksi-tombol' }, simpanW, resetW)));
  }

  // ============================================================
  // SUPER ADMIN: PENGATURAN & RAHASIA
  // ============================================================
  async function pgPengaturan(box) {
    var r = await call('sPengaturanGet');
    if (!r.ok) { galat(box, r); return; }
    var p = r.data.pengaturan, ras = r.data.rahasia;
    var f = {
      nama_web: el('input', { id: 'pg-nama_web', type: 'text', maxlength: '40', value: p.nama_web }),
      nama_instansi: el('input', { id: 'pg-nama_instansi', type: 'text', maxlength: '120', value: p.nama_instansi }),
      kontak_nama: el('input', { id: 'pg-kontak_nama', type: 'text', maxlength: '60', value: p.kontak_nama, placeholder: 'Petugas Dispersip HSS' }),
      kontak_wa: el('input', { id: 'pg-kontak_wa', type: 'tel', maxlength: '16', value: p.kontak_wa, placeholder: '08xxxxxxxxxx' }),
      turnstile_site_key: el('input', { id: 'pg-turnstile_site_key', type: 'text', maxlength: '80', value: p.turnstile_site_key, autocomplete: 'off' }),
      google_client_id: el('input', { id: 'pg-google_client_id', type: 'text', maxlength: '120', value: p.google_client_id, autocomplete: 'off', placeholder: '1234-abc.apps.googleusercontent.com' }),
      wa_aktif: el('select', { id: 'pg-wa_aktif' }, [opsi('TIDAK', 'Nonaktif'), opsi('YA', 'Aktif')])
    };
    f.wa_aktif.value = p.wa_aktif === 'YA' ? 'YA' : 'TIDAK';
    var simpan = el('button', { class: 'btn btn-primary', type: 'submit' }, 'Simpan pengaturan');
    var form = el('form', { class: 'panel-white', novalidate: true },
      el('h2', {}, 'Pengaturan situs'),
      el('div', { class: 'grid-form' },
        field('Nama singkat situs', f.nama_web, 'pg-nama_web'), field('Nama instansi', f.nama_instansi, 'pg-nama_instansi'),
        field('Tulisan di kartu "Hubungi Admin" (nama petugas)', f.kontak_nama, 'pg-kontak_nama'), field('Nomor WA petugas', f.kontak_wa, 'pg-kontak_wa'),
        field('Turnstile Site key', f.turnstile_site_key, 'pg-turnstile_site_key'), field('Google Client ID (login admin)', f.google_client_id, 'pg-google_client_id'),
        field('Notifikasi WhatsApp', f.wa_aktif, 'pg-wa_aktif')),
      el('p', { class: 'muted kecil' }, 'Notifikasi WhatsApp baru berjalan bila token Fonnte juga sudah diisi di bawah.'),
      simpan);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var nilai = {}; Object.keys(f).forEach(function (k) { nilai[k] = f[k].value; });
      simpan.disabled = true;
      var x = await call('sPengaturanSimpan', { nilai: nilai });
      simpan.disabled = false;
      if (!x.ok) { if (x.error.fields) tampilErr(x.error.fields, 'pg'); toast(x.error.message, 'error'); return; }
      toast('Pengaturan disimpan.', 'ok'); SA.segarkan(); SA.muatUlang();
    });

    // Rahasia: tidak pernah ditampilkan utuh; kosong = tidak berubah
    function blokRahasia(kunci, judul, petunjuk) {
      var inp = el('input', { id: 'rs-' + kunci, type: 'password', autocomplete: 'new-password', maxlength: '300',
        placeholder: ras[kunci] ? 'Tersimpan: ' + ras[kunci] : 'Belum diisi' });
      var s = el('button', { class: 'btn btn-primary', type: 'button' }, 'Simpan');
      var h = el('button', { class: 'btn', type: 'button' }, 'Hapus');
      s.addEventListener('click', async function () {
        if (!inp.value.trim()) { toast('Isi nilai baru terlebih dahulu.', 'info'); return; }
        s.disabled = true;
        var x = await call('sRahasiaSimpan', { kunci: kunci, nilai: inp.value });
        s.disabled = false; inp.value = '';
        if (!x.ok) { toast(x.error.message, 'error'); return; }
        ras[kunci] = x.data.masked; inp.placeholder = 'Tersimpan: ' + x.data.masked; toast('Tersimpan.', 'ok');
      });
      dua(h, 'Yakin hapus?', async function () {
        var x = await call('sRahasiaSimpan', { kunci: kunci, nilai: '__HAPUS__' });
        if (!x.ok) { toast(x.error.message, 'error'); return; }
        ras[kunci] = ''; inp.placeholder = 'Belum diisi'; toast('Dihapus.', 'ok');
      });
      return el('div', { class: 'field' }, el('label', { for: 'rs-' + kunci }, judul), inp, el('p', { class: 'muted kecil' }, petunjuk), el('div', { class: 'aksi-tombol' }, s, h));
    }
    box.replaceChildren(form,
      el('section', { class: 'panel-white', style: 'margin-top:20px' },
        el('h2', {}, 'Rahasia'),
        el('p', { class: 'muted kecil' }, 'Disimpan di server (Script Properties), tidak pernah dikirim kembali ke layar ini secara utuh.'),
        blokRahasia('FONNTE_TOKEN', 'Token Fonnte (WhatsApp)', 'Dari dashboard fonnte.com. Tanpa ini, notifikasi tidak terkirim.'),
        blokRahasia('TURNSTILE_SECRET', 'Turnstile Secret key', 'Dari dashboard Cloudflare. Tanpa ini, pemesanan ditolak.')));
  }

  // ============================================================
  // SUPER ADMIN: KEAMANAN
  // ============================================================
  async function pgKeamanan(box) {
    var lama = el('input', { id: 'kn-sandi_lama', type: 'password', autocomplete: 'current-password', maxlength: '100' });
    var baru = el('input', { id: 'kn-sandi_baru', type: 'password', autocomplete: 'new-password', maxlength: '100' });
    var ulang = el('input', { id: 'kn-ulang', type: 'password', autocomplete: 'new-password', maxlength: '100' });
    var simpan = el('button', { class: 'btn btn-primary', type: 'submit' }, 'Ganti sandi darurat');
    var kolomLama = sesi.me.darurat ? null : field('Sandi darurat lama', lama, 'kn-sandi_lama');
    var form = el('form', { class: 'panel-white', novalidate: true },
      el('h2', {}, 'Ganti sandi akses darurat'),
      el('p', { class: 'muted kecil' }, 'Minimal 12 karakter, memuat huruf dan angka. Simpan di pengelola sandi. Setelah diganti, semua sesi darurat berakhir.'),
      kolomLama, field('Sandi baru', baru, 'kn-sandi_baru'), field('Ulangi sandi baru', ulang, 'kn-ulang'), simpan);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (baru.value !== ulang.value) { tampilErr({ ulang: 'Pengulangan sandi tidak sama.' }, 'kn'); return; }
      simpan.disabled = true;
      var x = await call('sGantiSandiDarurat', { sandi_lama: lama.value, sandi_baru: baru.value });
      simpan.disabled = false;
      lama.value = ''; baru.value = ''; ulang.value = '';
      if (!x.ok) { if (x.error.fields) tampilErr(x.error.fields, 'kn'); toast(x.error.message, 'error'); return; }
      if (x.data.perluMasukLagi) keluar('Sandi diganti. Silakan masuk lagi dengan sandi baru.');
      else toast('Sandi darurat diganti.', 'ok');
    });

    var cabut = el('button', { class: 'btn', type: 'button' }, 'Keluarkan semua perangkat');
    dua(cabut, 'Yakin? Semua harus masuk lagi', async function () {
      var x = await call('sCabutSemuaSesi');
      if (x.ok) keluar('Semua sesi dicabut. Silakan masuk lagi.'); else toast(x.error.message, 'error');
    });
    box.replaceChildren(form,
      el('section', { class: 'panel-white', style: 'margin-top:20px' },
        el('h2', {}, 'Sesi'),
        el('p', { class: 'muted kecil' }, 'Sesi berlaku 8 jam dan berakhir otomatis setelah 30 menit tidak aktif. Gunakan tombol ini bila perangkat hilang atau akun diduga disalahgunakan.'),
        cabut));
  }

  window.SAAdmin = { render: render };
})();
