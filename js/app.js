/* Sewa Aula Dispersip HSS — SPA publik (vanilla JS, tanpa framework, tanpa CDN)
   Semua data pengguna ditampilkan lewat textContent (anti-XSS). */
(function () {
  'use strict';

  var GAS_URL = (window.APP_CONFIG && window.APP_CONFIG.GAS_URL) || '';
  var view = document.getElementById('view');
  var toastEl = document.getElementById('toast');

  var FASILITAS = ['Aula', 'Halaman'];
  var KEGIATAN_AULA = ['Rapat/Seminar', 'Keagamaan dan Sosial', 'Komersial', 'Perkawinan'];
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
    chevR: '<path d="m9 18 6-6-6-6"/>'
  };

  var landing = null;
  var kalCache = {};
  var filterAktif = 'Semua';
  var pesan = { bulan: bulanIni(), tanggal: '', fasilitas: 'Aula', kegiatan: '', tarifId: '', sesi: [] };
  var reqSesi = 0;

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

  function bacaBase64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { reject(new Error('Berkas tidak bisa dibaca.')); };
      r.readAsDataURL(file);
    });
  }

  // ---------- Jaringan ----------
  async function api(metode, action, data, params) {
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
          body: JSON.stringify({ action: action, data: data || {} }),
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

  async function muatLanding(paksa) {
    if (landing && !paksa) return true;
    var r = await get('landing');
    if (r.ok) { landing = r.data; return true; }
    landing = null;
    return r.error ? r.error.message : 'Gagal memuat data.';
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
    if (r.nama === 'pesan') return renderPesan(r.p);
    if (r.nama === 'status') return renderStatus();
    if (r.nama === 'tarif') return renderTarif(r.p);
    if (r.nama === 'admin') return renderAdmin();
    return renderBeranda();
  }

  // ---------- Beranda ----------
  function kelompokTarif(daftar) {
    var map = {}, urut = [];
    (daftar || []).forEach(function (t) {
      var k = t.fasilitas + '|' + t.kegiatan;
      if (!map[k]) { map[k] = { fasilitas: t.fasilitas, kegiatan: t.kegiatan, min: Infinity, jumlah: 0, satuan: t.satuan }; urut.push(k); }
      map[k].jumlah++;
      if (t.harga > 0 && t.harga < map[k].min) map[k].min = t.harga;
    });
    return urut.map(function (k) { return map[k]; });
  }

  function tabFilter(onPilih) {
    return el('div', { class: 'tabs', role: 'group', 'aria-label': 'Filter jenis sewa' },
      ['Semua', 'Aula', 'Halaman'].map(function (f) {
        return el('button', {
          class: 'tab', type: 'button', 'aria-pressed': String(filterAktif === f),
          onclick: function () { filterAktif = f; onPilih(); }
        }, f);
      }));
  }

  var PROG = { yellow: 'var(--prog-yellow)', lilac: 'var(--prog-lilac)', blue: 'var(--prog-blue)' };

  function kartuGrup(g, warna) {
    var judul = g.fasilitas === 'Halaman' ? 'Halaman' : 'Aula · ' + g.kegiatan;
    var tujuan = '#/pesan?f=' + encodeURIComponent(g.fasilitas) + '&k=' + encodeURIComponent(g.kegiatan);
    return el('article', { class: 'card card-' + warna },
      el('span', { class: 'pill' }, g.fasilitas),
      el('h3', {}, judul),
      el('p', { class: 'sisa kecil muted' }, 'Memuat ketersediaan…'),
      el('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Sesi tersedia hari ini' },
        el('i', { class: 'bar-fill', 'data-key': g.fasilitas + '|' + g.kegiatan,
                  style: 'width:0%;background:' + PROG[warna] })),
      el('p', { class: 'kecil' }, 'Mulai ' + rupiah(g.min) + (g.satuan ? ' · ' + g.satuan : '')),
      el('div', { class: 'card-foot' },
        el('span', { class: 'kecil' }, g.jumlah + ' pilihan sesi'),
        el('a', { class: 'btn btn-primary', href: tujuan }, 'Pesan')));
  }

  // Isi bar "sesi tersedia hari ini" setelah kartu tampil (tidak memblokir tampilan)
  async function isiHariIni() {
    var r = await get('hariIni');
    view.querySelectorAll('.card').forEach(function (kartu) {
      var fill = kartu.querySelector('.bar-fill');
      var teks = kartu.querySelector('.sisa');
      if (!fill || !teks) return;
      var key = fill.getAttribute('data-key');
      var g = r.ok ? r.data.grup.filter(function (x) { return x.key === key; })[0] : null;
      if (!g) { teks.textContent = 'Ketersediaan belum bisa dimuat.'; return; }
      var persen = g.total ? Math.round(g.tersedia / g.total * 100) : 0;
      fill.style.width = persen + '%';
      teks.textContent = g.tersedia + ' dari ' + g.total + ' sesi tersedia hari ini';
    });
  }

  function renderBeranda() {
    var grup = kelompokTarif(landing.tarif).filter(function (g) {
      return filterAktif === 'Semua' || g.fasilitas === filterAktif;
    });
    var kartu = el('div', { class: 'cards' });
    grup.forEach(function (g, i) { kartu.appendChild(kartuGrup(g, WARNA[i % WARNA.length])); });
    if (!grup.length) kartu.appendChild(el('p', { class: 'muted' }, 'Belum ada tarif yang aktif.'));

    var nomor = landing.kontak_wa ? '62' + landing.kontak_wa.slice(1) : '';
    var kontak = el('aside', { class: 'dark' },
      el('span', { class: 'label-kuning' }, 'Hubungi Petugas'),
      el('h2', {}, landing.kontak_nama || 'Petugas Dispersip HSS'),
      el('p', { class: 'kecil' }, nomor ? 'Tanyakan jadwal dan tata cara sewa langsung ke petugas.' : 'Nomor petugas belum diatur.'),
      nomor ? el('a', { class: 'btn btn-primary', href: 'https://wa.me/' + nomor, target: '_blank', rel: 'noopener' }, 'Hubungi via WhatsApp') : null);

    var tata = el('section', { class: 'panel-white' },
      el('h2', {}, 'Tata Cara Menyewa Aula'),
      el('ol', { class: 'langkah' }, LANGKAH.map(function (t) { return el('li', {}, t); })),
      el('div', { class: 'catatan' }, 'Pembayaran hanya di tempat setelah pesanan disetujui. Tidak ada pembayaran online.'));

    view.replaceChildren(
      el('div', { class: 'page-head' },
        el('div', {},
          el('h1', {}, 'Sewa Aula'),
          el('p', { class: 'muted' }, 'Cek tanggal kosong, pilih sesi, lalu kirim pesanan.')),
        el('a', { class: 'btn btn-primary', href: '#/pesan' }, 'Pesan Sekarang')),
      el('div', { class: 'page-head', style: 'margin-bottom:12px' }, tabFilter(renderBeranda)),
      kartu,
      el('div', { class: 'row2' }, tata, kontak));
    isiHariIni();
  }

  // ---------- Kalender & pemesanan ----------
  function renderPesan(p) {
    if (p.f && FASILITAS.indexOf(p.f) > -1) pesan.fasilitas = p.f;
    if (p.k && KEGIATAN_AULA.indexOf(p.k) > -1) pesan.kegiatan = p.k;

    var kalWrap = el('div', { class: 'kalender', 'aria-live': 'polite' });
    var selFas = el('select', { id: 'fas', name: 'fasilitas' },
      FASILITAS.map(function (f) { return el('option', { value: f }, f); }));
    selFas.value = pesan.fasilitas;

    var kegWrap = el('div', { class: 'field' },
      el('label', { for: 'keg' }, 'Jenis Kegiatan'),
      el('select', { id: 'keg', name: 'kegiatan' },
        [el('option', { value: '' }, 'Pilih jenis kegiatan')]
          .concat(KEGIATAN_AULA.map(function (k) { return el('option', { value: k }, k); }))));
    var selKeg = kegWrap.querySelector('select');
    selKeg.value = pesan.kegiatan;

    var sesiBox = el('div', { class: 'sesi-list', id: 'sesi' });
    var nama = el('input', { id: 'nama', type: 'text', maxlength: '80', placeholder: 'Masukkan nama Anda', autocomplete: 'name' });
    var instansi = el('input', { id: 'instansi', type: 'text', maxlength: '120', placeholder: 'Masukkan nama instansi Anda' });
    var wa = el('input', { id: 'wa', type: 'tel', inputmode: 'numeric', maxlength: '13', placeholder: 'Masukkan nomor WA Anda', autocomplete: 'tel' });
    var berkas = el('input', { id: 'surat', type: 'file', accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png' });
    var ringkas = el('strong', { id: 'harga' }, '—');
    var tombol = el('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Kirim Pesanan');
    var hasil = el('div', { id: 'hasil' });
    var form = el('form', { class: 'panel-white', novalidate: true },
      el('h2', {}, 'Isi Data Pesanan'),
      el('div', { class: 'field' }, el('label', { for: 'fas' }, 'Fasilitas'), selFas),
      kegWrap,
      el('div', { class: 'field' }, el('span', { class: 'lbl' }, 'Sesi (jam)'), sesiBox, el('p', { class: 'err', id: 'err-tarif_id' })),
      el('div', { class: 'grid-form' },
        el('div', { class: 'field' }, el('label', { for: 'nama' }, 'Nama'), nama, el('p', { class: 'err', id: 'err-nama' })),
        el('div', { class: 'field' }, el('label', { for: 'instansi' }, 'Instansi'), instansi, el('p', { class: 'err', id: 'err-instansi' })),
        el('div', { class: 'field penuh' }, el('label', { for: 'wa' }, 'No HP / WA'), wa, el('p', { class: 'err', id: 'err-no_wa' }))),
      el('div', { class: 'field' },
        el('label', { for: 'surat' }, 'Surat Permohonan (PDF, JPG, atau PNG, maks. 2 MB)'),
        el('div', { class: 'dropzone' }, berkas),
        el('p', { class: 'err', id: 'err-surat' })),
      el('div', { class: 'ringkas' }, el('span', {}, 'Total harga'), ringkas),
      tombol);

    var kalWrapBaru = el('section', { class: 'panel-white' },
      el('h2', {}, 'Pilih Tanggal'),
      kalWrap,
      el('div', { class: 'legenda' },
        el('span', {}, el('i', { style: 'background:#fff' }), 'Kosong'),
        el('span', {}, el('i', { style: 'background:var(--kal-sebagian)' }), 'Sebagian terisi'),
        el('span', {}, el('i', { style: 'background:var(--kal-penuh)' }), 'Penuh')),
      el('p', { class: 'err', id: 'err-tanggal' }));

    view.replaceChildren(
      el('div', { class: 'page-head' }, el('h1', {}, 'Kalender & Pesan')),
      el('div', { class: 'row2' }, kalWrapBaru, form),
      hasil);

    // Perubahan fasilitas: kegiatan hanya untuk Aula
    selFas.addEventListener('change', function () {
      pesan.fasilitas = selFas.value;
      pesan.kegiatan = '';
      selKeg.value = '';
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
    kegWrap.hidden = pesan.fasilitas !== 'Aula';
    renderKal();
    loadSesi();
  }

  async function renderKal() {
    var ui = pesan._ui;
    if (!ui) return;
    var b = pesan.bulan;
    var kunci = b.getFullYear() + '-' + pad(b.getMonth() + 1);
    ui.kalWrap.replaceChildren(el('p', { class: 'muted' }, 'Memuat kalender…'));
    if (!kalCache[kunci]) {
      var r = await get('kalender', { bulan: kunci });
      if (!r.ok) { ui.kalWrap.replaceChildren(el('p', { class: 'err' }, r.error.message)); return; }
      kalCache[kunci] = r.data.hari;
    }
    var hari = kalCache[kunci];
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
      el('button', { class: 'ikon-btn', type: 'button', 'aria-label': 'Bulan sebelumnya', onclick: function () {
        pesan.bulan = new Date(b.getFullYear(), b.getMonth() - 1, 1); renderKal(); } }, ikonEl('chevL')),
      el('strong', {}, b.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })),
      el('button', { class: 'ikon-btn', type: 'button', 'aria-label': 'Bulan berikutnya', onclick: function () {
        pesan.bulan = new Date(b.getFullYear(), b.getMonth() + 1, 1); renderKal(); } }, ikonEl('chevR')));
    ui.kalWrap.replaceChildren(head, grid);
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
      ui.sesiBox.replaceChildren(el('p', { class: 'muted kecil' }, 'Pilih tanggal di kalender terlebih dahulu.'));
      return;
    }
    if (butuhKeg && !pesan.kegiatan) {
      ui.sesiBox.replaceChildren(el('p', { class: 'muted kecil' }, 'Pilih jenis kegiatan untuk melihat sesi yang kosong.'));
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
    if (f.instansi.length < 3) errs.instansi = 'Instansi minimal 3 karakter.';
    if (!/^08\d{8,11}$/.test(f.no_wa)) errs.no_wa = 'Nomor WA hanya angka, diawali 08 (10–13 digit).';
    if (!f.tanggal) errs.tanggal = 'Pilih tanggal di kalender.';
    if (!f.tarif_id) errs.tarif_id = 'Pilih sesi yang tersedia.';
    var file = ui.berkas.files && ui.berkas.files[0];
    if (!file) errs.surat = 'Unggah surat permohonan.';
    else if (file.size > MAKS_SURAT) errs.surat = 'Ukuran berkas maksimal 2 MB.';
    else if (JENIS_SURAT.indexOf(file.type) < 0) errs.surat = 'Jenis berkas harus PDF, JPG, atau PNG.';
    if (Object.keys(errs).length) {
      tampilErr(errs);
      toast('Periksa kembali isian yang berwarna merah.', 'error');
      return;
    }

    ui.tombol.disabled = true;
    ui.tombol.textContent = 'Mengirim…';
    try {
      f.surat_base64 = await bacaBase64(file);
      f.surat_mime = file.type;
      f.surat_nama = file.name;
      var r = await post('pesan', f);
      if (r.ok) {
        tampilKode(r.data);
        ui.form.hidden = true;
      } else {
        if (r.error && r.error.fields) tampilErr(r.error.fields);
        toast((r.error && r.error.message) || 'Pesanan gagal dikirim.', 'error');
      }
    } catch (e) {
      toast('Berkas tidak bisa dibaca. Coba unggah ulang.', 'error');
    } finally {
      ui.tombol.disabled = false;
      ui.tombol.textContent = 'Kirim Pesanan';
    }
  }

  function tampilKode(d) {
    var ui = pesan._ui;
    var tombolSalin = el('button', { class: 'btn', type: 'button', onclick: function () { salin(d.kode, tombolSalin); } }, 'Salin Kode');
    ui.hasil.replaceChildren(el('section', { class: 'panel-white', style: 'margin-top:20px' },
      el('span', { class: 'label-kuning' }, 'Pesanan diterima'),
      el('h2', { style: 'margin-top:12px' }, 'Simpan kode pesanan Anda'),
      el('div', { class: 'kode-box', id: 'kode-pesanan' }, d.kode),
      el('p', {}, d.fasilitas + ' · ' + d.tanggal + ' · ' + d.sesi),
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

    var form = el('form', { class: 'panel-white', novalidate: true },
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
        el('dt', {}, 'Tanggal'), el('dd', {}, escText(d.tanggal)),
        el('dt', {}, 'Fasilitas'), el('dd', {}, escText(d.fasilitas)),
        el('dt', {}, 'Sesi'), el('dd', {}, escText(d.sesi) + ' · ' + escText(d.jam)),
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
      if (!grup[k]) { grup[k] = { judul: t.fasilitas === 'Halaman' ? 'Halaman' : 'Aula · ' + t.kegiatan, baris: [] }; urut.push(k); }
      grup[k].baris.push(t);
    });
    var kartu = urut.filter(function (k) { return !q || grup[k].judul.toLowerCase().indexOf(q) > -1; })
      .map(function (k, i) {
        return el('section', { class: 'card card-' + WARNA[i % WARNA.length], style: 'margin-bottom:20px' },
          el('h3', {}, grup[k].judul),
          el('table', { class: 'tabel' },
            el('thead', {}, el('tr', {}, el('th', {}, 'Sesi'), el('th', {}, 'Satuan'), el('th', {}, 'Harga'))),
            el('tbody', {}, grup[k].baris.map(function (t) {
              return el('tr', {}, el('td', {}, t.sesi + ' (' + t.jam_mulai + '–' + t.jam_selesai + ')'), el('td', {}, t.satuan), el('td', {}, rupiah(t.harga)));
            }))));
      });
    view.replaceChildren(
      el('div', { class: 'page-head' }, el('h1', {}, 'Tarif Sewa'), el('p', { class: 'muted' }, 'Tarif resmi Gedung Perpustakaan. Pembayaran di tempat setelah disetujui.')),
      ...(kartu.length ? kartu : [el('p', { class: 'muted' }, q ? 'Tidak ada tarif yang cocok dengan pencarian.' : 'Tarif belum tersedia.')]));
  }

  // ---------- Admin (belum aktif, Tahap 6) ----------
  function renderAdmin() {
    view.replaceChildren(el('section', { class: 'panel-white' },
      el('h2', {}, 'Login Admin'),
      el('p', { class: 'muted' }, 'Halaman admin (login Google dan dashboard pesanan) dibangun pada tahap berikutnya.')));
  }

  // ---------- Inisialisasi ----------
  document.querySelectorAll('[data-ico]').forEach(function (n) { n.innerHTML = svg(n.getAttribute('data-ico')); });
  document.getElementById('cari').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var v = document.getElementById('cari-input').value.trim();
    location.hash = '#/tarif' + (v ? '?q=' + encodeURIComponent(v) : '');
  });
  window.addEventListener('hashchange', render);
  render();
})();
