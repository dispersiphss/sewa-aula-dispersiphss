/* Sewa Aula Dispersip HSS — SPA publik (vanilla JS, tanpa framework, tanpa CDN)
   Semua data pengguna ditampilkan lewat textContent (anti-XSS). */
(function () {
  'use strict';

  var GAS_URL = (window.APP_CONFIG && window.APP_CONFIG.GAS_URL) || '';
  var view = document.getElementById('view');
  var toastEl = document.getElementById('toast');

  var FASILITAS = ['Aula', 'Halaman'];
  var KEGIATAN_AULA = ['Rapat/Seminar', 'Keagamaan dan Sosial', 'Komersial', 'Perkawinan'];   // cadangan bila tarif belum termuat

  // Jenis kegiatan Aula diambil dari tarif aktif, jadi paket baru dari Admin langsung muncul di form
  function daftarKegiatanAula() {
    var urut = [];
    ((landing && landing.tarif) || []).forEach(function (t) {
      if (t.fasilitas === 'Aula' && urut.indexOf(t.kegiatan) < 0) urut.push(t.kegiatan);
    });
    return urut.length ? urut : KEGIATAN_AULA;
  }
  var WARNA = ['yellow', 'lilac', 'blue'];
  var HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  var MAKS_SURAT = 2 * 1024 * 1024;
  var JENIS_SURAT = ['application/pdf', 'image/jpeg', 'image/png'];
  var LANGKAH = [
    'Lihat kalender dan pilih tanggal yang masih tersedia.',
    'Pilih fasilitas, jenis kegiatan, dan sesi.',
    'Isi nama, instansi, nomor WA, dan unggah surat permohonan.',
    'Kirim pesanan. Kode pesanan muncul di layar dan dikirim otomatis ke WhatsApp Anda.',
    'Tunggu persetujuan petugas. Hasilnya diberitahukan lewat WhatsApp.',
    'Setelah disetujui, pembayaran dilakukan di tempat, di kantor Dispersip.'
  ];

  var ICON = {
    home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="7.5" r="1"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>',
    chevL: '<path d="m15 18-6-6 6-6"/>',
    chevR: '<path d="m9 18 6-6-6-6"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'
  };

  var landing = null;
  var kalCache = {};
  var pesan = { bulan: bulanIni(), tanggal: '', fasilitas: 'Aula', kegiatan: '', tarifId: '', sesi: [] };
  var reqSesi = 0;

  // ---------- Mesin data kalender (cache + prefetch + tanpa panggilan ganda) ----------
  var kalWaktu = {};       // kunci -> waktu simpan
  var kalJalan = {};       // kunci -> promise yang sedang berjalan
  var KAL_BASI = 60000;    // lewat 60 dtk: tampil dulu, segarkan di latar
  var KAL_STORE = 'kal_v1';

  try {
    var tersimpan = JSON.parse(sessionStorage.getItem(KAL_STORE) || '{}');
    Object.keys(tersimpan).forEach(function (k) { kalCache[k] = tersimpan[k].h; kalWaktu[k] = tersimpan[k].t; });
  } catch (e) { /* abaikan */ }

  function simpanKal(kunci, hari) {
    kalCache[kunci] = hari;
    kalWaktu[kunci] = Date.now();
    try {
      var o = {};
      Object.keys(kalCache).forEach(function (k) { o[k] = { h: kalCache[k], t: kalWaktu[k] || 0 }; });
      sessionStorage.setItem(KAL_STORE, JSON.stringify(o));
    } catch (e) { /* penyimpanan penuh/ditolak: abaikan */ }
  }

  function kosongkanKal() {
    kalCache = {}; kalWaktu = {};
    try { sessionStorage.removeItem(KAL_STORE); } catch (e) { /* abaikan */ }
  }

  function tambahBulan(key, n) {
    var d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + n, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }

  // Muat 4 bulan sekaligus (1 panggilan); panggilan yang sama tidak diulang
  function muatKal(fas, key) {
    var j = fas + '|' + key;
    if (kalJalan[j]) return kalJalan[j];
    kalJalan[j] = (async function () {
      var r = await get('kalenderRentang', { bulan: key, fasilitas: fas, jumlah: 4 });
      if (r.ok && r.data && r.data.bulan) {
        Object.keys(r.data.bulan).forEach(function (k) { simpanKal(fas + '|' + k, r.data.bulan[k]); });
        return { ok: true };
      }
      if (r.error && r.error.code === 'AKSI') {          // backend lama: satu bulan saja
        var o = await get('kalender', { bulan: key, fasilitas: fas });
        if (o.ok) { simpanKal(fas + '|' + key, o.data.hari); return { ok: true }; }
        return o;
      }
      return r;
    })();
    kalJalan[j].then(function () { delete kalJalan[j]; }, function () { delete kalJalan[j]; });
    return kalJalan[j];
  }

  // Ada di cache -> langsung dipakai (bila basi, disegarkan di latar lalu onUbah dipanggil)
  async function dapatKal(fas, key, onUbah) {
    var k = fas + '|' + key;
    if (kalCache[k]) {
      if (Date.now() - (kalWaktu[k] || 0) > KAL_BASI && !kalJalan[k]) {
        muatKal(fas, key).then(function (r) { if (r && r.ok && onUbah) onUbah(); });
      }
      return { ok: true, hari: kalCache[k] };
    }
    var r = await muatKal(fas, key);
    if (r && r.ok && kalCache[k]) return { ok: true, hari: kalCache[k] };
    return { ok: false, error: (r && r.error) || { message: 'Gagal memuat kalender.' } };
  }

  // Siapkan bulan berikutnya selagi pengguna melihat bulan ini
  function siapkanKal(fas, key) {
    [1, 2].forEach(function (n) {
      var nk = tambahBulan(key, n);
      if (!kalCache[fas + '|' + nk]) { muatKal(fas, nk); }
    });
  }

  // ---------- Utilitas ----------
  function svg(nama) {
    return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[nama] + '</svg>';
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    var anak = Array.prototype.slice.call(arguments, 2);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === false || v === null || v === undefined) return;
        if (k === 'class') node.className = v;
        else if (k.indexOf('on') === 0) node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : String(v));
      });
    }
    anak.forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) node.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
      else node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function bulanIni() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); }
  function isoLokal(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function rupiah(n) { return 'Rp ' + Number(n || 0).toLocaleString('id-ID'); }
  // "2026-12-19" -> "19 Desember 2026"
  var NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  function tglIndo(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return m && NAMA_BULAN[Number(m[2]) - 1] ? Number(m[3]) + ' ' + NAMA_BULAN[Number(m[2]) - 1] + ' ' + m[1] : String(s || '');
  }
  // Selalu berupa jam: "08.00 – 13.00" atau "08.00 – 24.00"
  function teksSesi(d) {
    var jam = escText(d.jam).replace(/:/g, '.');
    if (jam) return jam;
    return escText(d.sesi).replace(/\s*-\s*/, ' – ');
  }
  function escText(s) { return String(s === null || s === undefined ? '' : s); }

  var toastTimer = null;
  function toast(msg, tipe) {
    toastEl.textContent = msg;
    toastEl.className = 'toast show toast-' + (tipe || 'info');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = 'toast'; }, 5000);
  }

  // Pesan error form hilang otomatis setelah 5 detik (PRD 7.7)
  function tampilErr(map) {
    Object.keys(map).forEach(function (k) {
      var n = document.getElementById('err-' + k);
      if (!n) return;
      n.textContent = map[k];
      setTimeout(function () { if (n.textContent === map[k]) n.textContent = ''; }, 5000);
    });
  }

  // Gambar dikecilkan (maks. 1600 px, JPEG) agar unggahan ringan; PDF dikirim apa adanya.
  // Dipanggil begitu berkas dipilih, jadi saat tombol kirim ditekan datanya sudah siap.
  function siapkanBerkas(file) {
    return new Promise(function (resolve, reject) {
      if (file.type === 'application/pdf') {
        bacaBase64(file).then(function (b) { resolve({ b64: b, mime: file.type, nama: file.name }); }, reject);
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var skala = Math.min(1, 1600 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * skala));
        c.height = Math.max(1, Math.round(img.height * skala));
        var g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);   // latar putih untuk PNG transparan
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (blob) {
          if (!blob) { reject(new Error('Gambar tidak bisa diproses.')); return; }
          bacaBase64(blob).then(function (b) { resolve({ b64: b, mime: 'image/jpeg', nama: 'surat.jpg' }); }, reject);
        }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Gambar tidak bisa dibaca.')); };
      img.src = url;
    });
  }

  function bacaBase64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { reject(new Error('Berkas tidak bisa dibaca.')); };
      r.readAsDataURL(file);
    });
  }

  // ---------- Jaringan ----------
  async function api(metode, action, data, params, token) {
    if (!GAS_URL || GAS_URL.indexOf('ISI_') === 0) {
      return { ok: false, error: { message: 'Alamat backend belum diisi di js/config.js.' } };
    }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 45000);
    try {
      var res;
      if (metode === 'GET') {
        var qs = new URLSearchParams(Object.assign({ action: action }, params || {}));
        res = await fetch(GAS_URL + '?' + qs.toString(), { signal: ctrl.signal });
      } else {
        res = await fetch(GAS_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: action, data: data || {}, token: token || undefined }),
          signal: ctrl.signal
        });
      }
      return await res.json();
    } catch (e) {
      return { ok: false, error: { message: 'Koneksi bermasalah. Periksa jaringan Anda lalu coba lagi.' } };
    } finally {
      clearTimeout(timer);
    }
  }
  function get(action, params) { return api('GET', action, null, params); }
  function post(action, data) { return api('POST', action, data); }
  function postAuth(action, data, token) { return api('POST', action, data, null, token); }

  var hariIniData = null;
  var hariIniWaktu = 0;

  // Satu panggilan untuk seluruh kerangka: tarif, ketersediaan hari ini, dan kalender bulan ini
  async function muatLanding(paksa) {
    if (landing && !paksa) return true;
    var r = await get('boot');
    if (r.ok) {
      landing = r.data.landing;
      hariIniData = r.data.hariIni;
      hariIniWaktu = Date.now();
      if (r.data.kalender && r.data.bulan) simpanKal('Aula|' + r.data.bulan, r.data.kalender.hari);
      if (r.data.kalenderBulan) Object.keys(r.data.kalenderBulan).forEach(function (k) { simpanKal('Aula|' + k, r.data.kalenderBulan[k]); });
      return true;
    }
    if (r.error && r.error.code === 'AKSI') {   // backend lama belum mengenal 'boot'
      var l = await get('landing');
      if (l.ok) { landing = l.data; return true; }
      r = l;
    }
    landing = null;
    return r.error ? r.error.message : 'Gagal memuat data.';
  }

  async function ambilHariIni() {
    if (hariIniData && Date.now() - hariIniWaktu < 60000) return hariIniData;
    var r = await get('hariIni');
    if (r.ok) { hariIniData = r.data; hariIniWaktu = Date.now(); return hariIniData; }
    return null;
  }

  // Identitas, logo, dan warna yang diatur Super Admin. Nilai di config.js hanya cadangan.
  var PETA_TEMA = { primary: '--primary', accent: '--accent', charcoal: '--charcoal', ivory: '--ivory', kuning: '--card-yellow', ungu: '--card-lilac', biru: '--card-blue' };
  function terapkanTampilan() {
    if (!landing) return;
    var c = window.APP_CONFIG || {};
    var nama = landing.nama_instansi || c.NAMA_INSTANSI;
    var bn = document.getElementById('brand-nama');
    if (nama && bn) bn.textContent = nama;
    if (landing.nama_web) document.title = landing.nama_web;
    var box = document.getElementById('logo');
    var logo = landing.logo || c.LOGO_URL;
    if (logo) box.replaceChildren(el('img', { class: 'logo-img', src: logo, alt: 'Logo instansi' }));
    else box.textContent = c.INISIAL || 'SA';
    // Ikon tab browser (favicon): dari Super Admin bila ada, jika tidak kembali ke ikon bawaan
    var tautIkon = document.querySelector('link[rel="icon"]');
    if (tautIkon) {
      if (!tautIkon.getAttribute('data-asli')) tautIkon.setAttribute('data-asli', tautIkon.getAttribute('href'));
      if (landing.ikon_situs) {
        tautIkon.removeAttribute('type');
        tautIkon.removeAttribute('sizes');
        tautIkon.setAttribute('href', landing.ikon_situs);
      } else {
        tautIkon.setAttribute('href', tautIkon.getAttribute('data-asli'));
      }
    }
    var t = landing.tema || {};
    Object.keys(PETA_TEMA).forEach(function (k) {
      if (/^#[0-9a-f]{6}$/i.test(t[k] || '')) document.documentElement.style.setProperty(PETA_TEMA[k], t[k]);
      else document.documentElement.style.removeProperty(PETA_TEMA[k]);
    });
    var m = document.querySelector('meta[name="theme-color"]');
    if (m && /^#[0-9a-f]{6}$/i.test(t.charcoal || '')) m.setAttribute('content', t.charcoal);
  }

  // ---------- Router ----------
  function rute() {
    var h = (location.hash || '#/beranda').replace(/^#\/?/, '');
    var bagian = h.split('?');
    var p = {};
    if (bagian[1]) new URLSearchParams(bagian[1]).forEach(function (v, k) { p[k] = v; });
    return { nama: bagian[0] || 'beranda', p: p };
  }

  async function render() {
    var r = rute();
    document.querySelectorAll('[data-route]').forEach(function (a) {
      if (a.getAttribute('data-route') === r.nama) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    view.replaceChildren(el('p', { class: 'muted' }, 'Memuat…'));
    var ok = await muatLanding();
    if (ok !== true) {
      view.replaceChildren(el('section', { class: 'panel-white' },
        el('h2', {}, 'Data belum bisa dimuat'),
        el('p', { class: 'muted' }, typeof ok === 'string' ? ok : 'Terjadi kendala.'),
        el('button', { class: 'btn', type: 'button', onclick: function () { render(); } }, 'Coba lagi')));
      return;
    }
    terapkanTampilan();
    if (r.nama === 'pesan') return renderPesan(r.p);
    if (r.nama === 'status') return renderStatus();
    if (r.nama === 'tarif') return renderTarif(r.p);
    if (r.nama === 'admin') return renderAdmin(r.p);
    return renderBeranda();
  }

  // ---------- Beranda ----------
  var LABEL_STATUS = { tersedia: 'Tersedia', terisi: 'Terisi', lewat: 'Sudah lewat' };

  // "08.00-13.00" tampil "08.00 – 13.00"; "Per hari" / "Sehari penuh" diberi keterangan jam
  function labelSesi(t) {
    if (/\d/.test(t.sesi)) return t.sesi.replace('-', ' – ');
    if (String(t.sesi).trim().toLowerCase() === 'per hari') return t.jam_mulai.replace(':', '.') + '-' + t.jam_selesai.replace(':', '.');
    return t.sesi + ' (' + t.jam_mulai.replace(':', '.') + ' – ' + t.jam_selesai.replace(':', '.') + ')';
  }

  function rentangHarga(baris) {
    var h = baris.map(function (t) { return t.harga; }).filter(function (x) { return x > 0; });
    if (!h.length) return 'Belum ada tarif';
    var min = Math.min.apply(null, h), max = Math.max.apply(null, h);
    return min === max ? rupiah(min) : rupiah(min) + ' – ' + rupiah(max);
  }

  // Kelompokkan tarif per jenis kegiatan (satu aula, banyak jenis kegiatan)
  function kelompokKegiatan(fasilitas) {
    var map = {}, urut = [];
    (landing.tarif || []).filter(function (t) { return t.fasilitas === fasilitas; }).forEach(function (t) {
      if (!map[t.kegiatan]) { map[t.kegiatan] = []; urut.push(t.kegiatan); }
      map[t.kegiatan].push(t);
    });
    return urut.map(function (k) { return { kegiatan: k, baris: map[k] }; });
  }

  function kartuKegiatan(g, warna) {
    var catatan = g.kegiatan === 'Perkawinan'
      ? 'Satu hari penuh, termasuk penggunaan halaman'
      : 'Pilih salah satu sesi jam';
    return el('article', { class: 'card card-' + warna },
      el('h3', {}, g.kegiatan),
      el('p', { class: 'kecil' }, catatan),
      el('p', { class: 'harga-besar' }, rentangHarga(g.baris)),
      el('p', { class: 'kecil muted' }, g.baris[0].satuan),
      el('div', { class: 'card-foot' },
        el('span', { class: 'kecil' }, ''),
        el('a', { class: 'btn btn-primary', href: '#/pesan?f=Aula&k=' + encodeURIComponent(g.kegiatan) }, 'Pesan')));
  }

  function kartuFasilitasLain(g, judul, deskripsi, idStatus, warna, fasilitas) {
    return el('article', { class: 'card ' + warna },
      el('h3', {}, judul),
      el('p', { class: 'kecil' }, deskripsi),
      el('p', { class: 'harga-besar' }, rentangHarga(g.baris)),
      el('p', { class: 'kecil muted' }, g.baris[0].satuan),
      el('p', { class: 'kecil' }, el('strong', { id: idStatus }, 'Memuat ketersediaan…')),
      el('div', { class: 'card-foot' },
        el('span', { class: 'kecil' }, ''),
        el('a', { class: 'btn btn-primary', href: '#/pesan?f=' + encodeURIComponent(fasilitas) }, 'Pesan')));
  }

  function renderBeranda() {

    var nomor = landing.kontak_wa ? '62' + landing.kontak_wa.slice(1) : '';
    var kontak = el('aside', { class: 'dark' },
      el('span', { class: 'label-kuning' }, 'Hubungi Petugas'),
      el('h2', {}, landing.kontak_nama || 'Petugas Dispersip HSS'),
      el('p', { class: 'kecil' }, nomor ? 'Tanyakan jadwal dan tata cara sewa langsung ke petugas.' : 'Nomor petugas belum diatur.'),
      nomor ? el('a', { class: 'btn btn-primary', href: 'https://wa.me/' + nomor, target: '_blank', rel: 'noopener' }, 'Hubungi via WhatsApp') : null);

    var langkah = (landing.tata_cara && landing.tata_cara.length) ? landing.tata_cara : LANGKAH;
    var catatanTata = landing.tata_cara_catatan || 'Pembayaran hanya di tempat setelah pesanan disetujui. Tidak ada pembayaran online.';
    var tata = el('section', { class: 'panel-white' },
      el('h2', {}, 'Tata Cara Menyewa Aula'),
      el('ol', { class: 'langkah' }, langkah.map(function (t) { return el('li', {}, t); })),
      el('div', { class: 'catatan' }, catatanTata));

    view.replaceChildren(
      el('div', { class: 'page-head' },
        el('div', {},
          el('h1', {}, 'Sewa Aula Dispersip HSS'),
          el('p', { class: 'muted' }, 'Satu aula untuk berbagai kegiatan. Pilih jam yang masih kosong, lalu kirim pesanan.')),
        el('a', { class: 'btn btn-primary', href: '#/pesan' }, 'Pesan Sekarang')),

      el('section', { class: 'panel-white hero' },
        el('span', { class: 'label-kuning' }, 'Aula Dispersip HSS'),
        el('h2', { class: 'hero-judul' }, 'Ketersediaan jam hari ini'),
        el('div', { id: 'sesi-hari', class: 'sesi-hari' }, el('span', { class: 'muted kecil' }, 'Memuat…')),
        el('p', { class: 'kecil muted' }, 'Jam ini dipakai bersama semua jenis kegiatan. Kegiatan Komersial memakai jam 08.00–15.00 dan 15.00–24.00.'),
        el('a', { class: 'btn btn-primary', href: '#/pesan?f=Aula' }, 'Pesan Aula')),

      el('section', { class: 'panel-white' },
        el('h2', { class: 'bagian-judul' }, 'Kalender Ketersediaan Aula'),
        el('p', { class: 'muted kecil' }, 'Lihat tanggal yang sudah dipesan sebelum memesan. Pilih tanggal yang masih tersedia untuk lanjut memesan.'),
        el('div', { id: 'kal-beranda', class: 'kalender' }, el('p', { class: 'muted' }, 'Memuat kalender…')),
        el('div', { class: 'legenda' },
          el('span', {}, el('i', { style: 'background:#fff' }), 'Kosong'),
          el('span', {}, el('i', { style: 'background:var(--kal-sebagian)' }), 'Sebagian terpesan'),
          el('span', {}, el('i', { style: 'background:var(--kal-penuh)' }), 'Penuh')),
        el('a', { class: 'btn btn-primary btn-tarif', href: '#/tarif' }, 'Lihat Tarif Sewa')),

      el('div', { class: 'row2' }, tata, kontak));

    isiHariIni();
    renderKalBeranda();
  }

  // ---------- Kalender ketersediaan di beranda ----------
  var kalBeranda = bulanIni();

  async function renderKalBeranda() {
    var wadah = document.getElementById('kal-beranda');
    if (!wadah) return;
    var b = kalBeranda;
    var bulanKey = b.getFullYear() + '-' + pad(b.getMonth() + 1);
    if (!kalCache['Aula|' + bulanKey]) wadah.replaceChildren(el('p', { class: 'muted' }, 'Memuat kalender…'));
    var res = await dapatKal('Aula', bulanKey, function () { if (kalBeranda === b) renderKalBeranda(); });
    if (!document.getElementById('kal-beranda') || kalBeranda !== b) return;
    if (!res.ok) {
      wadah.replaceChildren(el('p', { class: 'err' }, res.error.message),
        el('button', { class: 'btn', type: 'button', onclick: function () { renderKalBeranda(); } }, 'Coba lagi'));
      return;
    }
    var hari = res.hari;
    var hariIniIso = isoLokal(new Date());
    var mulai = (new Date(b.getFullYear(), b.getMonth(), 1).getDay() + 6) % 7;
    var jumlah = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
    var namaBulan = b.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

    var grid = el('div', { class: 'kal-grid', role: 'grid' });
    HARI.forEach(function (h) { grid.appendChild(el('div', { class: 'kal-hari', role: 'columnheader' }, h)); });
    for (var i = 0; i < mulai; i++) grid.appendChild(el('div'));
    for (var d = 1; d <= jumlah; d++) {
      (function (day) {
        var iso = b.getFullYear() + '-' + pad(b.getMonth() + 1) + '-' + pad(day);
        var status = hari[iso] || 'kosong';
        var lewat = iso < hariIniIso;
        var label = { kosong: 'kosong', sebagian: 'sebagian terpesan', penuh: 'penuh' }[status];
        var cls = 'hari st-' + status + (lewat ? ' kosong-lewat' : '') + (iso === hariIniIso ? ' kb-hariini' : '');
        grid.appendChild(el('button', {
          type: 'button', class: cls, disabled: lewat || status === 'penuh',
          title: day + ' ' + namaBulan + ': ' + label,
          'aria-label': day + ' ' + namaBulan + ', ' + label,
          onclick: function () { location.hash = '#/pesan?f=Aula&t=' + iso; }
        }, String(day)));
      })(d);
    }
    var head = el('div', { class: 'kalender-head' },
      el('button', { class: 'ikon-btn', type: 'button', 'aria-label': 'Bulan sebelumnya', disabled: bulanKey <= isoLokal(new Date()).slice(0, 7), onclick: function () {
        kalBeranda = new Date(b.getFullYear(), b.getMonth() - 1, 1); renderKalBeranda(); } }, ikonEl('chevL')),
      el('strong', {}, namaBulan),
      el('button', { class: 'ikon-btn', type: 'button', 'aria-label': 'Bulan berikutnya', onclick: function () {
        kalBeranda = new Date(b.getFullYear(), b.getMonth() + 1, 1); renderKalBeranda(); } }, ikonEl('chevR')));
    wadah.replaceChildren(head, grid);
    siapkanKal('Aula', bulanKey);
  }

  // Isi jam hari ini dan status halaman setelah halaman tampil
  async function isiHariIni() {
    var data = await ambilHariIni();
    var box = document.getElementById('sesi-hari');
    if (box) {
      if (!data) {
        box.replaceChildren(el('span', { class: 'muted kecil' }, 'Ketersediaan belum bisa dimuat.'));
      } else if (!data.aula_sesi.length) {
        box.replaceChildren(el('span', { class: 'muted kecil' }, 'Belum ada jam sewa yang aktif.'));
      } else {
        box.replaceChildren(...data.aula_sesi.map(function (s) {
          return el('div', { class: 'slot slot-' + s.status },
            el('strong', {}, s.label),
            el('span', {}, LABEL_STATUS[s.status] || s.status));
        }));
      }
    }
    [['status-halaman', 'Halaman']].forEach(function (x) {
      var n = document.getElementById(x[0]);
      if (!n) return;
      if (!data) { n.textContent = 'Ketersediaan belum bisa dimuat.'; return; }
      var g = data.grup.filter(function (y) { return y.fasilitas === x[1]; })[0];
      n.textContent = g && g.tersedia > 0 ? 'Tersedia hari ini' : 'Sudah dipesan hari ini';
    });
  }

  // ---------- Verifikasi keamanan (Cloudflare Turnstile) ----------
  var tsWidget = null;
  var tsToken = '';

  function pasangTurnstile(wadah) {
    var key = (landing && landing.turnstile_site_key) || (window.APP_CONFIG || {}).TURNSTILE_SITE_KEY;
    if (!key) {
      wadah.replaceChildren(el('p', { class: 'err' }, 'Verifikasi keamanan belum diatur. Super Admin mengisi Site key di menu Pengaturan.'));
      return;
    }
    var coba = 0;
    (function tunggu() {
      if (window.turnstile && window.turnstile.render) {
        tsToken = '';
        tsWidget = window.turnstile.render(wadah, {
          sitekey: key,
          callback: function (t) { tsToken = t; },
          'expired-callback': function () { tsToken = ''; },
          'error-callback': function () { tsToken = ''; }
        });
      } else if (coba++ < 50) {
        setTimeout(tunggu, 200); // skrip Turnstile belum selesai dimuat
      }
    })();
  }

  function resetTurnstile() {
    tsToken = '';
    if (tsWidget !== null && window.turnstile && window.turnstile.reset) window.turnstile.reset(tsWidget);
  }

  // ---------- Kalender & pemesanan ----------
  function renderPesan(p) {
    if (p.f && FASILITAS.indexOf(p.f) > -1) pesan.fasilitas = p.f;
    if (p.k && daftarKegiatanAula().indexOf(p.k) > -1) pesan.kegiatan = p.k;
    if (p.t && /^\d{4}-\d{2}-\d{2}$/.test(p.t)) {
      pesan.tanggal = p.t;
      pesan.bulan = new Date(Number(p.t.slice(0, 4)), Number(p.t.slice(5, 7)) - 1, 1);
    }

    var kalWrap = el('div', { class: 'kalender', 'aria-live': 'polite' });
    var selFas = el('select', { id: 'fas', name: 'fasilitas' },
      FASILITAS.map(function (f) { return el('option', { value: f }, f); }));
    selFas.value = pesan.fasilitas;

    var kegWrap = el('div', { class: 'field' },
      el('label', { for: 'keg' }, 'Jenis Kegiatan'),
      el('select', { id: 'keg', name: 'kegiatan' },
        [el('option', { value: '' }, 'Pilih jenis kegiatan')]
          .concat(daftarKegiatanAula().map(function (k) { return el('option', { value: k }, k); }))));
    var selKeg = kegWrap.querySelector('select');
    selKeg.value = pesan.kegiatan;

    var sesiBox = el('div', { class: 'sesi-list', id: 'sesi' });
    var nama = el('input', { id: 'nama', type: 'text', maxlength: '80', placeholder: 'Masukkan nama Anda', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false' });
    var instansi = el('input', { id: 'instansi', type: 'text', maxlength: '120', placeholder: 'Masukkan nama instansi Anda', autocomplete: 'off', spellcheck: 'false' });
    var wa = el('input', { id: 'wa', type: 'tel', inputmode: 'numeric', maxlength: '13', placeholder: 'Masukkan nomor WA Anda', autocomplete: 'off' });
    var berkas = el('input', { id: 'surat', class: 'dz-input', type: 'file', accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png' });
    var dzIsi = el('div', { class: 'dz-isi' },
      el('span', { class: 'dz-ikon' }, ikonEl('upload')),
      el('strong', {}, 'Pilih berkas atau seret ke sini'),
      el('span', { class: 'kecil muted' }, 'PDF, JPG, atau PNG · maks. 2 MB'));
    var dzNama = el('strong', { class: 'dz-nama' });
    var dzUkuran = el('span', { class: 'kecil muted' });
    var dzGanti = el('button', { class: 'dz-ganti', type: 'button', onclick: function (ev) {
      ev.preventDefault(); ev.stopPropagation(); berkas.value = ''; perbaruiZona(); berkas.dispatchEvent(new Event('change'));
    } }, 'Hapus');
    var dzInfo = el('div', { class: 'dz-info' },
      el('span', { class: 'dz-ikon' }, ikonEl('file')),
      el('span', { class: 'dz-teks' }, dzNama, dzUkuran), dzGanti);
    dzInfo.hidden = true;
    var zona = el('label', { class: 'dropzone', for: 'surat' }, berkas, dzIsi, dzInfo);
    function ukuranBerkas(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
    function perbaruiZona() {
      var f = berkas.files && berkas.files[0];
      dzIsi.hidden = !!f; dzInfo.hidden = !f;
      zona.classList.toggle('terisi', !!f);
      if (f) { dzNama.textContent = f.name; dzUkuran.textContent = ukuranBerkas(f.size); }
    }
    ['dragenter', 'dragover'].forEach(function (n) {
      zona.addEventListener(n, function (ev) { ev.preventDefault(); zona.classList.add('seret'); });
    });
    ['dragleave', 'drop'].forEach(function (n) {
      zona.addEventListener(n, function (ev) { ev.preventDefault(); zona.classList.remove('seret'); });
    });
    zona.addEventListener('drop', function (ev) {
      var fl = ev.dataTransfer && ev.dataTransfer.files;
      if (!fl || !fl.length) return;
      try { berkas.files = fl; berkas.dispatchEvent(new Event('change')); } catch (e) { /* peramban lama: pakai tombol pilih */ }
    });
    var ringkas = el('strong', { id: 'harga' }, '—');
    var captchaBox = el('div', { class: 'cf-box' });
    var tombol = el('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Kirim Pesanan');
    var hasil = el('div', { id: 'hasil' });
    var form = el('form', { class: 'panel-white', novalidate: true, autocomplete: 'off' },
      el('h2', {}, 'Isi Data Pesanan'),
      el('div', { class: 'field' }, el('label', { for: 'fas' }, 'Fasilitas'), selFas),
      kegWrap,
      el('div', { class: 'field' }, el('span', { class: 'lbl' }, 'Sesi (jam)'), sesiBox, el('p', { class: 'err', id: 'err-tarif_id' })),
      el('div', { class: 'grid-form' },
        el('div', { class: 'field' }, el('label', { for: 'nama' }, 'Nama'), nama, el('p', { class: 'err', id: 'err-nama' })),
        el('div', { class: 'field' }, el('label', { for: 'instansi' }, 'Instansi (opsional)'), instansi, el('p', { class: 'err', id: 'err-instansi' })),
        el('div', { class: 'field penuh' }, el('label', { for: 'wa' }, 'No HP / WA'), wa, el('p', { class: 'err', id: 'err-no_wa' }))),
      el('div', { class: 'field' },
        el('label', { for: 'surat' }, 'Surat Permohonan (PDF, JPG, atau PNG, maks. 2 MB)'),
        zona,
        el('p', { class: 'err', id: 'err-surat' })),
      el('div', { class: 'field' }, el('span', { class: 'lbl' }, 'Verifikasi keamanan'), captchaBox, el('p', { class: 'err', id: 'err-captcha' })),
      el('div', { class: 'ringkas' }, el('span', {}, 'Total harga'), ringkas),
      tombol);

    var kalWrapBaru = el('section', { class: 'panel-white' },
      el('h2', {}, 'Pilih Tanggal'),
      kalWrap,
      el('div', { class: 'legenda' },
        el('span', {}, el('i', { style: 'background:#fff' }), 'Kosong'),
        el('span', {}, el('i', { style: 'background:var(--kal-sebagian)' }), 'Sebagian terpesan'),
        el('span', {}, el('i', { style: 'background:var(--kal-penuh)' }), 'Penuh')),
      el('p', { class: 'err', id: 'err-tanggal' }));

    view.replaceChildren(
      el('div', { class: 'page-head' }, el('h1', {}, 'Kalender & Pesan')),
      el('div', { class: 'row2' }, kalWrapBaru, el('div', {}, form, hasil)));

    // Perubahan fasilitas: kegiatan hanya untuk Aula
    selFas.addEventListener('change', function () {
      pesan.fasilitas = selFas.value;
      pesan.kegiatan = '';
      selKeg.value = '';
      renderKal();
      loadSesi();
    });
    selKeg.addEventListener('change', function () {
      pesan.kegiatan = selKeg.value;
      loadSesi();
    });
    form.addEventListener('submit', kirim);

    // Simpan referensi agar kegWrap bisa disembunyikan saat Halaman dipilih
    pesan._ui = { kegWrap: kegWrap, sesiBox: sesiBox, ringkas: ringkas, tombol: tombol, hasil: hasil, form: form,
                  nama: nama, instansi: instansi, wa: wa, berkas: berkas, kalWrap: kalWrap, selFas: selFas };
    berkas.addEventListener('change', function () {
      perbaruiZona();
      pesan._surat = null;
      var f = berkas.files && berkas.files[0];
      if (!f || JENIS_SURAT.indexOf(f.type) < 0) return;
      if (f.type === 'application/pdf' && f.size > MAKS_SURAT) return;
      pesan._surat = siapkanBerkas(f);
      pesan._surat.catch(function () { /* galat ditangani saat kirim */ });
    });
    kegWrap.hidden = pesan.fasilitas !== 'Aula';
    renderKal();
    loadSesi();
    pasangTurnstile(captchaBox);
  }

  async function renderKal() {
    var ui = pesan._ui;
    if (!ui) return;
    var b = pesan.bulan;
    var bulanKey = b.getFullYear() + '-' + pad(b.getMonth() + 1);
    var kunci = pesan.fasilitas + '|' + bulanKey;
    if (!kalCache[kunci]) ui.kalWrap.replaceChildren(el('p', { class: 'muted' }, 'Memuat kalender…'));
    var res = await dapatKal(pesan.fasilitas, bulanKey, function () { if (pesan._ui === ui && pesan.bulan === b) renderKal(); });
    if (pesan._ui !== ui || pesan.bulan !== b) return;      // pengguna sudah pindah bulan
    if (!res.ok) { ui.kalWrap.replaceChildren(el('p', { class: 'err' }, res.error.message)); return; }
    var hari = res.hari;
    var hariIniIso = isoLokal(new Date());
    var mulai = (new Date(b.getFullYear(), b.getMonth(), 1).getDay() + 6) % 7;
    var jumlah = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();

    var grid = el('div', { class: 'kal-grid', role: 'grid' });
    HARI.forEach(function (h) { grid.appendChild(el('div', { class: 'kal-hari', role: 'columnheader' }, h)); });
    for (var i = 0; i < mulai; i++) grid.appendChild(el('div'));
    for (var d = 1; d <= jumlah; d++) {
      (function (day) {
        var iso = b.getFullYear() + '-' + pad(b.getMonth() + 1) + '-' + pad(day);
        var status = hari[iso] || 'kosong';
        var lewat = iso < hariIniIso;
        var nonaktif = lewat || status === 'penuh';
        var label = { kosong: 'kosong', sebagian: 'sebagian terisi', penuh: 'penuh' }[status];
        var cls = 'hari st-' + status + (pesan.tanggal === iso ? ' pilih' : '') + (lewat ? ' kosong-lewat' : '');
        grid.appendChild(el('button', {
          type: 'button', class: cls, disabled: nonaktif,
          'aria-label': day + ' ' + b.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) + ', ' + label,
          'aria-pressed': String(pesan.tanggal === iso),
          onclick: function () {
            pesan.tanggal = iso;
            ui.kalWrap.querySelector('.err') && (ui.kalWrap.querySelector('.err').textContent = '');
            renderKal();
            loadSesi();
          }
        }, String(day)));
      })(d);
    }

    var head = el('div', { class: 'kalender-head' },
      el('button', { class: 'ikon-btn', type: 'button', 'aria-label': 'Bulan sebelumnya', disabled: bulanKey <= isoLokal(new Date()).slice(0, 7), onclick: function () {
        pesan.bulan = new Date(b.getFullYear(), b.getMonth() - 1, 1); renderKal(); } }, ikonEl('chevL')),
      el('strong', {}, b.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })),
      el('button', { class: 'ikon-btn', type: 'button', 'aria-label': 'Bulan berikutnya', onclick: function () {
        pesan.bulan = new Date(b.getFullYear(), b.getMonth() + 1, 1); renderKal(); } }, ikonEl('chevR')));
    ui.kalWrap.replaceChildren(head, grid);
    siapkanKal(pesan.fasilitas, bulanKey);
  }

  function ikonEl(n) {
    var s = el('span');
    s.innerHTML = svg(n);
    return s;
  }

  // Sesi baru tampil setelah jenis kegiatan dipilih (Aula) atau setelah fasilitas (Halaman)
  async function loadSesi() {
    var ui = pesan._ui;
    if (!ui) return;
    var reqId = ++reqSesi;
    pesan.tarifId = '';
    pesan.sesi = [];
    perbaruiHarga();
    ui.kegWrap.hidden = pesan.fasilitas !== 'Aula';

    var butuhKeg = pesan.fasilitas === 'Aula';
    if (!pesan.tanggal) {
      ui.sesiBox.replaceChildren(el('p', { class: 'kecil teks-merah' }, 'Pilih tanggal di kalender terlebih dahulu.'));
      return;
    }
    if (butuhKeg && !pesan.kegiatan) {
      ui.sesiBox.replaceChildren(el('p', { class: 'kecil teks-merah' }, 'Pilih jenis kegiatan untuk melihat sesi yang kosong.'));
      return;
    }
    ui.sesiBox.replaceChildren(el('p', { class: 'muted kecil' }, 'Memuat sesi…'));
    var r = await get('slot', {
      tanggal: pesan.tanggal,
      fasilitas: pesan.fasilitas,
      kegiatan: butuhKeg ? pesan.kegiatan : 'Umum'
    });
    if (reqId !== reqSesi) return; // ada pilihan lebih baru
    if (!r.ok) { ui.sesiBox.replaceChildren(el('p', { class: 'err' }, r.error.message)); return; }

    pesan.sesi = r.data.sesi || [];
    if (!pesan.sesi.length) {
      ui.sesiBox.replaceChildren(el('p', { class: 'muted kecil' }, 'Tidak ada sesi yang kosong pada tanggal ini.'));
      return;
    }
    ui.sesiBox.replaceChildren(...pesan.sesi.map(function (s) {
      var input = el('input', { type: 'radio', name: 'sesi', value: s.id, onchange: function () {
        pesan.tarifId = s.id;
        perbaruiHarga(s);
        var e = document.getElementById('err-tarif_id'); if (e) e.textContent = '';
      } });
      return el('label', { class: 'sesi-opsi' },
        el('span', {}, input, ' ', el('strong', {}, s.sesi), el('br'), el('span', { class: 'kecil muted' }, s.kegiatan + ' · ' + s.jam_mulai + '–' + s.jam_selesai)),
        el('span', { class: 'harga' }, rupiah(s.harga) + (s.satuan ? ' ' + s.satuan : '')));
    }));
  }

  function perbaruiHarga(s) {
    var ui = pesan._ui;
    if (!ui) return;
    ui.ringkas.textContent = s ? rupiah(s.harga) : '—';
  }

  async function kirim(ev) {
    ev.preventDefault();
    var ui = pesan._ui;
    var f = {
      nama: ui.nama.value.trim(),
      instansi: ui.instansi.value.trim(),
      no_wa: ui.wa.value.replace(/\s+/g, ''),
      tanggal: pesan.tanggal,
      tarif_id: pesan.tarifId
    };
    var errs = {};
    if (f.nama.length < 3) errs.nama = 'Nama minimal 3 karakter.';
    if (!/^08\d{8,11}$/.test(f.no_wa)) errs.no_wa = 'Nomor WA hanya angka, diawali 08 (10–13 digit).';
    if (!f.tanggal) errs.tanggal = 'Pilih tanggal di kalender.';
    if (!f.tarif_id) errs.tarif_id = 'Pilih sesi yang tersedia.';
    if (!tsToken) errs.captcha = 'Selesaikan verifikasi keamanan.';
    var file = ui.berkas.files && ui.berkas.files[0];
    if (!file) errs.surat = 'Unggah surat permohonan.';
    else if (JENIS_SURAT.indexOf(file.type) < 0) errs.surat = 'Jenis berkas harus PDF, JPG, atau PNG.';
    else if (file.type === 'application/pdf' && file.size > MAKS_SURAT) errs.surat = 'Ukuran PDF maksimal 2 MB.';
    else if (file.size > 25 * 1024 * 1024) errs.surat = 'Ukuran berkas terlalu besar.';
    if (Object.keys(errs).length) {
      tampilErr(errs);
      toast('Periksa kembali isian yang berwarna merah.', 'error');
      return;
    }

    ui.tombol.disabled = true;
    ui.tombol.textContent = 'Menyiapkan berkas…';
    try {
      var surat = await (pesan._surat || siapkanBerkas(file));
      if (surat.b64.length * 0.75 > MAKS_SURAT) {
        tampilErr({ surat: 'Ukuran berkas maksimal 2 MB. Coba foto dengan resolusi lebih kecil.' });
        toast('Berkas terlalu besar.', 'error');
        return;
      }
      ui.tombol.textContent = 'Mengirim…';
      f.surat_base64 = surat.b64;
      f.surat_mime = surat.mime;
      f.surat_nama = surat.nama;
      f.turnstile_token = tsToken;
      var r = await post('pesan', f);
      if (r.ok) {
        kosongkanKal();     // kalender berubah, muat ulang saat dibuka lagi
        hariIniData = null;
        tampilKode(r.data);
        ui.form.hidden = true;
      } else {
        if (r.error && r.error.fields) tampilErr(r.error.fields);
        toast((r.error && r.error.message) || 'Pesanan gagal dikirim.', 'error');
      }
    } catch (e) {
      toast('Berkas tidak bisa dibaca. Coba unggah ulang.', 'error');
    } finally {
      resetTurnstile(); // token hanya bisa dipakai sekali
      ui.tombol.disabled = false;
      ui.tombol.textContent = 'Kirim Pesanan';
    }
  }

  function tampilKode(d) {
    var ui = pesan._ui;
    var tombolSalin = el('button', { class: 'btn', type: 'button', onclick: function () { salin(d.kode, tombolSalin); } }, 'Salin Kode');
    ui.hasil.replaceChildren(el('section', { class: 'panel-white hasil-kode' },
      el('span', { class: 'label-kuning' }, 'Pesanan terkirim'),
      el('h2', { style: 'margin-top:12px' }, 'Simpan kode pesanan Anda'),
      el('div', { class: 'kode-box', id: 'kode-pesanan' }, d.kode),
      el('p', {}, d.fasilitas + ' · ' + tglIndo(d.tanggal) + ' · ' + d.sesi),
      el('p', { class: 'muted kecil' }, 'Kode ini dibutuhkan untuk cek status, bersama nomor HP yang Anda daftarkan. Status: Menunggu persetujuan petugas.'),
      tombolSalin,
      el('p', {}, el('a', { href: '#/status' }, 'Cek status pesanan'))));
    ui.hasil.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function salin(teks, tombol) {
    var asli = tombol.textContent;
    function sukses() { tombol.textContent = 'Tersalin'; setTimeout(function () { tombol.textContent = asli; }, 2000); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(teks).then(sukses, function () { toast('Salin manual: ' + teks, 'info'); });
    } else {
      toast('Salin manual: ' + teks, 'info');
    }
  }

  // ---------- Cek status ----------
  function renderStatus() {
    var kodeIn = el('input', { id: 'kode', type: 'text', maxlength: '16', placeholder: 'Contoh: SA-7K4Q9M2X', autocapitalize: 'characters', autocomplete: 'off' });
    var waIn = el('input', { id: 'wa', type: 'tel', inputmode: 'numeric', maxlength: '13', placeholder: 'Masukkan nomor WA Anda', autocomplete: 'off' });
    var hasil = el('div', { id: 'hasil-status' });
    var tombol = el('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Cek Status');

    var form = el('form', { class: 'panel-white', novalidate: true, autocomplete: 'off' },
      el('h2', {}, 'Cek Status Pesanan'),
      el('p', { class: 'muted kecil' }, 'Masukkan kode pesanan dan nomor HP yang dipakai saat memesan.'),
      el('div', { class: 'field' }, el('label', { for: 'kode' }, 'Kode Pesanan'), kodeIn, el('p', { class: 'err', id: 'err-kode' })),
      el('div', { class: 'field' }, el('label', { for: 'wa' }, 'No HP / WA'), waIn, el('p', { class: 'err', id: 'err-wa' })),
      tombol);

    view.replaceChildren(
      el('div', { class: 'page-head' }, el('h1', {}, 'Cek Status')),
      el('div', { class: 'row2' }, form, el('div', {}, hasil)));

    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var kode = kodeIn.value.trim().toUpperCase();
      var wa = waIn.value.replace(/\s+/g, '');
      if (!/^SA-[A-Z2-9]{8}$/.test(kode)) { tampilErr({ kode: 'Format kode: SA- diikuti 8 karakter.' }); return; }
      if (!/^08\d{8,11}$/.test(wa)) { tampilErr({ wa: 'Nomor WA hanya angka, diawali 08.' }); return; }
      tombol.disabled = true; tombol.textContent = 'Memeriksa…';
      var r = await post('cekStatus', { kode: kode, no_wa: wa });
      tombol.disabled = false; tombol.textContent = 'Cek Status';
      if (!r.ok) {
        hasil.replaceChildren(el('section', { class: 'panel-white' }, el('p', { class: 'err' }, r.error.message)));
        return;
      }
      tampilStatus(hasil, r.data);
    });
  }

  function tampilStatus(wadah, d) {
    var kelas = { 'Menunggu': 'status-menunggu', 'Disetujui': 'status-disetujui', 'Ditolak': 'status-ditolak' }[d.status] || 'status-menunggu';
    wadah.replaceChildren(el('section', { class: 'panel-white' },
      el('span', { class: 'status-pill ' + kelas }, d.status),
      el('dl', { class: 'daftar-info' },
        el('dt', {}, 'Tanggal'), el('dd', {}, tglIndo(d.tanggal)),
        el('dt', {}, 'Fasilitas'), el('dd', {}, escText(d.fasilitas)),
        el('dt', {}, 'Sesi'), el('dd', {}, teksSesi(d)),
        el('dt', {}, 'Kode'), el('dd', {}, escText(d.kode))),
      d.status === 'Ditolak' && d.alasan_tolak ? el('p', { class: 'catatan' }, 'Alasan: ' + d.alasan_tolak) : null,
      d.status === 'Disetujui' ? el('p', { class: 'catatan' }, 'Disetujui. Pembayaran dilakukan di tempat di kantor Dispersip.') : null));
  }

  // ---------- Tarif ----------
  function renderTarif(p) {
    var q = (p.q || '').toLowerCase();
    var grup = {}, urut = [];
    (landing.tarif || []).forEach(function (t) {
      var k = t.fasilitas + '|' + t.kegiatan;
      if (!grup[k]) { grup[k] = { judul: t.fasilitas === 'Halaman' ? 'Halaman' : t.kegiatan, baris: [] }; urut.push(k); }
      grup[k].baris.push(t);
    });
    var kartu = urut.filter(function (k) { return !q || grup[k].judul.toLowerCase().indexOf(q) > -1; })
      .map(function (k, i) {
        return el('section', { class: 'card card-' + WARNA[i % WARNA.length], style: 'margin-bottom:20px' },
          el('h3', {}, grup[k].judul),
          el('table', { class: 'tabel' },
            el('thead', {}, el('tr', {}, el('th', {}, 'Sesi'), el('th', {}, 'Satuan'), el('th', {}, 'Harga'))),
            el('tbody', {}, grup[k].baris.map(function (t) {
              return el('tr', {}, el('td', {}, labelSesi(t)), el('td', {}, t.satuan), el('td', {}, rupiah(t.harga)));
            }))));
      });
    view.replaceChildren(
      el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, 'Tarif Sewa'), el('p', { class: 'muted' }, 'Tarif aula menurut jenis kegiatan, dan tarif halaman. Pembayaran di tempat setelah disetujui.'))),
      ...(kartu.length ? kartu : [el('p', { class: 'muted' }, q ? 'Tidak ada tarif yang cocok dengan pencarian.' : 'Tarif belum tersedia.')]));
  }

  // ---------- Admin & Super Admin (modul js/admin.js dimuat saat dibutuhkan) ----------
  window.SA = {
    el: el, svg: svg, get: get, post: post, postAuth: postAuth, rupiah: rupiah, tglIndo: tglIndo, toast: toast, view: view,
    landing: function () { return landing; },
    segarkan: function () { try { kosongkanKal(); } catch (e) { /* abaikan */ } hariIniData = null; },
    muatUlang: async function () { landing = null; var ok = await muatLanding(true); if (ok === true) terapkanTampilan(); return ok; }
  };

  function renderAdmin(p) {
    view.replaceChildren(el('p', { class: 'muted' }, 'Memuat…'));
    var tampil = function () { window.SAAdmin.render(p || {}); };
    if (window.SAAdmin) { tampil(); return; }
    var s = document.createElement('script');
    s.src = 'js/admin.js';
    s.onload = tampil;
    s.onerror = function () { view.replaceChildren(el('section', { class: 'panel-white' }, el('p', { class: 'err' }, 'Modul admin gagal dimuat. Muat ulang halaman.'))); };
    document.head.appendChild(s);
  }

  // ---------- Inisialisasi ----------
  // Identitas instansi dari js/config.js
  var cfg = window.APP_CONFIG || {};
  if (cfg.NAMA_INSTANSI && document.getElementById('brand-nama')) document.getElementById('brand-nama').textContent = cfg.NAMA_INSTANSI;
  var logoBox = document.getElementById('logo');
  if (cfg.LOGO_URL) {
    logoBox.replaceChildren(el('img', { class: 'logo-img', src: cfg.LOGO_URL, alt: 'Logo instansi' }));
  } else if (cfg.INISIAL) {
    logoBox.textContent = cfg.INISIAL;
  }
  document.querySelectorAll('[data-ico]').forEach(function (n) { n.innerHTML = svg(n.getAttribute('data-ico')); });
  window.addEventListener('hashchange', render);
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* PWA opsional */ });
  }
})();
