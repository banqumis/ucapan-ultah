/* app.js — Birthday Assistant (vanilla JS). Data di memori + cache lokal (SWR): pindah menu = 0 permintaan jaringan; tulis = optimistic UI. */
(function () {
'use strict';
const GAS = (window.APP_CONFIG || {}).GAS_URL;
const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = 'bday_v1', BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'], HR = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
let S = { token: '', exp: 0, kontak: [], log: [], set: {}, status: {} }, tab = 'home', dirty = {}, pend = 0, ready = false;
const F = { q: '', kat: '', st: '', sel: false, ids: {} }, LP = { t: 'grafik', rasio: 'bulan', ft: { q: '', kat: '', bln: '', st: '' }, fl: { st: '', a: '', b: '' } };

/* ---------- util ---------- */
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 2400); }
function simpanCache() { try { localStorage.setItem(LS, JSON.stringify({ token: S.token, exp: S.exp, kontak: S.kontak, log: S.log, set: S.set, status: S.status })); } catch (e) { } }
function sync(d) { pend += d; $('#syncDot').classList.toggle('sync', pend > 0); }
async function api(action, data) {
  sync(1);
  try {
    const r = await fetch(GAS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token: S.token, data }) });
    const j = await r.json(); if (j.code === 'AUTH') { keluar(); throw new Error(j.message); } return j;
  } catch (e) { return { success: false, message: e.message || 'Tidak dapat terhubung ke server.' }; } finally { sync(-1); }
}
const warna = s => ['#F97316', '#EA580C', '#D97706', '#0D9488', '#7C3AED', '#DB2777', '#2563EB', '#16A34A'][[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % 8];
const inisial = n => String(n).trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const avatar = n => `<div class="av" style="background:${warna(n)}">${esc(inisial(n))}</div>`;
const tampilWa = w => '+' + w.slice(0, 2) + ' ' + w.slice(2, 5) + '-' + w.slice(5, 9) + '-' + w.slice(9);
const fmtTgl = (y, m, d) => d + ' ' + BLN[m - 1] + ' ' + y;
const fmtLahir = t => { const p = t.split('-').map(Number); return p[2] + ' ' + BLN[p[1] - 1].slice(0, 3) + ' ' + p[0]; };

/* ---------- waktu (zona Asia/Jakarta) & hitung mundur ---------- */
function todayJkt() { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).split('-').map(Number); return { y: p[0], m: p[1], d: p[2] }; }
const kab = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
function nextOcc(tgl, t) {
  const p = tgl.split('-').map(Number), now0 = Date.UTC(t.y, t.m - 1, t.d);
  for (let y = t.y; y <= t.y + 1; y++) { let d = p[2]; if (p[1] === 2 && d === 29 && !kab(y)) d = 28; const u = Date.UTC(y, p[1] - 1, d); if (u >= now0) return { y, m: p[1], d, ms: u - 7 * 3600e3, today: u === now0, dow: new Date(u).getUTCDay() }; }
}
const sisaHari = o => Math.floor((o.ms - Date.now()) / 864e5);

/* ---------- validasi (cermin dari server) ---------- */
function hp62(s) { s = String(s == null ? '' : s).replace(/[^\d+]/g, ''); if (s[0] === '+') s = s.slice(1); if (s.indexOf('0') === 0) s = '62' + s.slice(1); else if (s.indexOf('8') === 0) s = '62' + s; return s; }
const hpOk = s => /^628\d{8,12}$/.test(s);
function tglNyata(y, m, d) { const th = todayJkt().y; if (y < 1900 || y > th || m < 1 || m > 12 || d < 1 || d > 31) return ''; const t = new Date(Date.UTC(y, m - 1, d)); if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return ''; return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); }
function parseTgl(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) { const t = new Date(v.getTime() + 12 * 3600e3); return tglNyata(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
  if (typeof v === 'number') { const t = new Date(Math.round((v - 25569) * 864e5) + 12 * 3600e3); return tglNyata(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return tglNyata(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))) return tglNyata(+m[3], +m[2], +m[1]);
  return '';
}
function dariNip(nip) { nip = String(nip || '').replace(/\D/g, ''); if (nip.length < 8) return ''; const y = +nip.slice(0, 4); if (y < 1940 || y > todayJkt().y - 15) return ''; return tglNyata(y, +nip.slice(4, 6), +nip.slice(6, 8)); }
const AGAMA = ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'];
function agamaBaku(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return '';
  if (/^(islam|muslim|muslimah|moslem)$/.test(s)) return 'Islam';
  if (/kat(h)?olik/.test(s)) return 'Katolik';
  if (/^(kristen|protestan|kristen protestan)$/.test(s)) return 'Kristen';
  if (s === 'hindu') return 'Hindu';
  if (/^bud(d)?ha$/.test(s)) return 'Buddha';
  if (/^k(h)?ong ?(h)?u ?cu$/.test(s)) return 'Konghucu';
  return '';
}
const opsiAgama = a => '<option value="">(kosong)</option>' + AGAMA.map(x => `<option${a === x ? ' selected' : ''}>${x}</option>`).join('');
function validasi(r) {
  const o = { nama: String(r.nama || '').trim(), kat: /^lain/i.test(String(r.kat || '')) ? 'Lainnya' : 'Teman Kantor', wa: hp62(r.wa), nip: '', tgl: '', agama: agamaBaku(r.agama), err: [], warn: [] };
  if (String(r.agama || '').trim() && !o.agama) o.warn.push('Agama tidak dikenal, dikosongkan');
  if (!o.nama) o.err.push('Nama kosong'); if (!hpOk(o.wa)) o.err.push('No WA tidak valid');
  const tin = parseTgl(r.tgl);
  if (o.kat === 'Teman Kantor' && String(r.nip || '').replace(/\D/g, '')) {
    o.nip = String(r.nip).replace(/\D/g, ''); if (o.nip.length !== 18) o.warn.push('Panjang NIP bukan 18 digit');
    const t = dariNip(o.nip);
    if (t && !tin) { o.tgl = t; o.warn.push('Tgl lahir dihitung dari NIP'); } else if (t && tin !== t) { o.tgl = tin; o.warn.push('Tgl lahir berbeda dari NIP (' + t + ')'); } else { o.tgl = tin; if (!t) o.warn.push('NIP tidak memuat tanggal lahir valid'); }
  } else o.tgl = tin;
  if (!o.tgl) o.err.push(r.tgl ? 'Tgl lahir tidak valid' : 'Tgl lahir kosong');
  return o;
}

/* ---------- sheet / dialog ---------- */
function bukaSheet(html, full) { const ov = $('#ov'); ov.innerHTML = `<div class="ov" data-a="tutupOv"><div class="sheet${full ? ' full' : ''}" role="dialog" aria-modal="true">${html}</div></div>`; document.body.style.overflow = 'hidden'; return $('.sheet', ov); }
function tutupSheet() { $('#ov').innerHTML = ''; document.body.style.overflow = ''; }
function konfirmasi(pesan, label) { return new Promise(res => { const s = bukaSheet(`<h3>${esc(pesan)}</h3><div class="acts"><button class="btn ghost" id="cNo" type="button">Batal</button><button class="btn bad" id="cYes" type="button">${esc(label || 'Ya')}</button></div>`); $('#cNo', s).onclick = () => { tutupSheet(); res(false); }; $('#cYes', s).onclick = () => { tutupSheet(); res(true); }; }); }
async function opt(apply, undo, call, okMsg) {
  apply(); simpanCache(); renderSemua();
  const r = await call();
  if (!r.success) { undo(); simpanCache(); renderSemua(); toast(r.message || 'Gagal menyimpan, perubahan dibatalkan.'); return r; }
  if (okMsg) toast(okMsg); return r;
}
function gabungKontak(arr) { const m = {}; S.kontak.forEach((k, i) => { m[k.id] = i; }); arr.forEach(k => { if (m[k.id] !== undefined) S.kontak[m[k.id]] = k; else S.kontak.push(k); }); }

/* ---------- BERANDA ---------- */
function renderHome() {
  const t = todayJkt(), info = S.kontak.filter(k => k.aktif).map(k => ({ k, o: nextOcc(k.tgl, t) })).sort((a, b) => a.o.ms - b.o.ms || a.k.nama.localeCompare(b.k.nama));
  const hari = info.filter(x => x.o.today), depan = info.filter(x => !x.o.today);
  let hero = '', kotak = '';
  if (hari.length) {
    const stat = k => { const l = S.log.filter(x => x.id === k.id && x.th === t.y && x.st !== 'Dilewati')[0]; return !l ? '<span class="pill warn">Menunggu ' + esc(S.set.JAM_KIRIM || '07:00') + '</span>' : l.st === 'Berhasil' ? '<span class="pill ok">' + (l.rs.indexOf('[UJI]') === 0 ? 'Uji coba terkirim' : 'Terkirim') + '</span>' : '<span class="pill bad">Gagal</span> <button class="btn sm" data-a="ulang" data-id="' + k.id + '" type="button">Kirim Ulang</button>'; };
    const cf = Array.from({ length: 14 }, (_, i) => `<span style="left:${i * 7.3}%;background:${['#FBBF24', '#fff', '#FDE68A', '#FED7AA'][i % 4]};animation-delay:${(i % 7) * .4}s"></span>`).join('');
    hero = `<div class="hero today"><div class="conf">${cf}</div><small>🎉</small><div class="big">Hari Ini!</div>${hari.map(x => `<div class="nm">${esc(x.k.nama)}</div><div style="margin:6px 0 10px">${stat(x.k)}</div>`).join('')}<div class="dt">${fmtTgl(t.y, t.m, t.d)} • ${HR[new Date(Date.UTC(t.y, t.m - 1, t.d)).getUTCDay()]}</div></div>`;
    const c = { Berhasil: 0, Gagal: 0, Dilewati: 0 }; S.log.filter(x => x.th === t.y && x.t.slice(0, 10) === t.y + '-' + ('0' + t.m).slice(-2) + '-' + ('0' + t.d).slice(-2)).forEach(x => { c[x.st] = (c[x.st] || 0) + 1; });
    kotak = `<div class="t3"><div><b>${c.Berhasil}</b><span>Terkirim</span></div><div><b>${c.Gagal}</b><span>Gagal</span></div><div><b>${c.Dilewati}</b><span>Dilewati</span></div></div>`;
  } else if (depan.length) {
    const n = depan[0]; hero = `<div class="hero"><small>Ulang tahun berikutnya untuk</small><div class="nm">${esc(n.k.nama)}</div><div class="big" id="cdD" data-ms="${n.o.ms}">${sisaHari(n.o)}</div><div class="unit">Hari</div><div class="dt">${fmtTgl(n.o.y, n.o.m, n.o.d)} • ${HR[n.o.dow]}</div></div>`;
    kotak = `<div class="t3" id="cdBox" data-ms="${n.o.ms}"><div><b id="cdH">00</b><span>Jam</span></div><div><b id="cdM">00</b><span>Menit</span></div><div><b id="cdS">00</b><span>Detik</span></div></div>`;
  } else hero = `<div class="hero"><div class="nm">Belum ada kontak</div><div class="dt">Tambahkan kontak untuk memulai hitung mundur.</div><p><button class="btn" style="background:#fff;color:#EA580C" data-a="tambah" type="button">Tambah Kontak</button></p></div>`;
  const up = depan.slice(0, 8).map(x => `<div class="row">${avatar(x.k.nama)}<div><div class="n">${esc(x.k.nama)}</div><div class="m">${x.o.d} ${BLN[x.o.m - 1].slice(0, 3)} • ${sisaHari(x.o) < 1 ? 'Kurang dari 1 hari' : 'Dalam ' + sisaHari(x.o) + ' hari'}</div></div><span class="chip">${esc(x.k.kat)}</span></div>`).join('');
  $('#v-home').innerHTML = `<div>${hero}</div><div style="display:grid;gap:14px">${kotak}<h2>Ulang Tahun Mendatang <a href="#" data-a="keKontak">Lihat semua</a></h2><div class="list">${up || '<div class="empty">Belum ada ulang tahun mendatang.</div>'}</div></div>`;
  tick();
}
function tick() {
  const b = $('#cdBox'); if (!b || tab !== 'home') return;
  const rem = Math.max(0, +b.dataset.ms - Date.now()), p = n => ('0' + n).slice(-2);
  $('#cdH').textContent = p(Math.floor(rem / 3.6e6) % 24); $('#cdM').textContent = p(Math.floor(rem / 6e4) % 60); $('#cdS').textContent = p(Math.floor(rem / 1e3) % 60);
  const d = $('#cdD'); if (d) d.textContent = Math.floor(rem / 864e5);
}

/* ---------- KONTAK ---------- */
function renderKontak() {
  $('#v-kontak').innerHTML = `<div class="row" style="grid-template-columns:1fr auto"><div><b id="kCount"></b></div><button class="btn sm ghost" data-a="pilih" type="button">${F.sel ? 'Selesai' : 'Pilih'}</button></div>
  <input id="kQ" name="cari-kontak" type="search" placeholder="Cari nama atau nomor WA" value="${esc(F.q)}" autocomplete="off">
  <div class="chips">${[['', 'Semua'], ['Teman Kantor', 'Teman Kantor'], ['Lainnya', 'Lainnya']].map(c => `<button type="button" data-a="fKat" data-v="${c[0]}" class="${F.kat === c[0] ? 'on' : ''}">${c[1]}</button>`).join('')}${[['', 'Semua status'], ['aktif', 'Aktif'], ['non', 'Nonaktif']].map(c => `<button type="button" data-a="fSt" data-v="${c[0]}" class="${F.st === c[0] ? 'on' : ''}">${c[1]}</button>`).join('')}</div>
  ${F.sel ? '<div class="acts" id="bulk"></div>' : ''}<div class="list" id="kList"></div>`;
  renderKList();
}
function kontakTersaring() { const q = F.q.toLowerCase(); return S.kontak.filter(k => (!q || k.nama.toLowerCase().indexOf(q) > -1 || k.wa.indexOf(q.replace(/\D/g, '') || '§') > -1) && (!F.kat || k.kat === F.kat) && (!F.st || (F.st === 'aktif') === k.aktif)).sort((a, b) => a.nama.localeCompare(b.nama)); }
function renderKList() {
  const l = kontakTersaring(); $('#kCount') && ($('#kCount').textContent = S.kontak.length + ' kontak' + (l.length !== S.kontak.length ? ' • ' + l.length + ' tampil' : ''));
  const n = Object.keys(F.ids).length, bk = $('#bulk'); if (bk) bk.innerHTML = `<span style="flex:1;align-self:center;font-weight:600">${n} dipilih</span><button class="btn sm ghost" data-a="bulk" data-v="nonaktif" type="button" ${n ? '' : 'disabled'}>Nonaktifkan</button><button class="btn sm bad" data-a="bulk" data-v="hapus" type="button" ${n ? '' : 'disabled'}>Hapus</button>`;
  $('#kList').innerHTML = l.length ? l.map(k => `<div class="row" ${F.sel ? `data-a="cek" data-id="${k.id}" style="cursor:pointer"` : ''}>${F.sel ? `<input type="checkbox" style="width:22px;min-height:22px" ${F.ids[k.id] ? 'checked' : ''} tabindex="-1">` : avatar(k.nama)}<div><div class="n">${esc(k.nama)} ${k.aktif ? '' : '<span class="pill mut">Nonaktif</span>'}</div><div class="m">${tampilWa(k.wa)} • ${fmtLahir(k.tgl)} • <span class="chip">${esc(k.kat)}</span> <span class="chip">${esc(k.agama || 'Agama kosong')}</span></div></div>${F.sel ? '' : `<button class="ibtn" data-a="menu" data-id="${k.id}" type="button" aria-label="Menu">⋮</button>`}</div>`).join('') : `<div class="empty">${S.kontak.length ? 'Tidak ada kontak yang cocok.' : 'Belum ada kontak'}${S.kontak.length ? '' : '<p><button class="btn" data-a="tambah" type="button">Tambah Kontak</button></p>'}</div>`;
}

function formKontak(k) {
  const e = !!k; k = k || { nama: '', kat: 'Teman Kantor', wa: '', nip: '', tgl: '', agama: '' };
  const s = bukaSheet(`<h3>${e ? 'Ubah Kontak' : 'Tambah Kontak'}</h3>
  <label>Nama<input id="fN" value="${esc(k.nama)}" autocomplete="off"></label>
  <label>Kategori<select id="fK"><option${k.kat === 'Teman Kantor' ? ' selected' : ''}>Teman Kantor</option><option${k.kat === 'Lainnya' ? ' selected' : ''}>Lainnya</option></select></label>
  <label>Agama<select id="fA">${opsiAgama(k.agama || '')}</select><small>Islam memakai Template 2, lainnya Template 1</small></label>
  <label>No WhatsApp<input id="fW" inputmode="tel" value="${esc(k.wa ? '0' + k.wa.slice(2) : '')}" placeholder="08xx atau 628xx"><small>Otomatis diubah ke format 62xxx</small></label>
  <label id="fNipW">NIP (opsional)<input id="fNip" inputmode="numeric" value="${esc(k.nip)}" placeholder="198503171234567890"><small>4 digit tahun, 2 bulan, 2 tanggal</small></label>
  <div id="fPrev" class="note ok" hidden></div>
  <label>Tgl Lahir<input id="fT" type="date" value="${esc(k.tgl)}"></label><div id="fErr" class="note bad" hidden></div>
  <div class="acts"><button class="btn ghost" data-a="tutupOv2" type="button">Batal</button><button class="btn" id="fSave" type="button">Simpan</button></div>`);
  const kat = () => $('#fK', s).value, prev = () => {
    $('#fNipW', s).hidden = kat() !== 'Teman Kantor'; const t = kat() === 'Teman Kantor' ? dariNip($('#fNip', s).value) : '', p = $('#fPrev', s);
    p.hidden = !t; if (t) { p.textContent = 'Tgl lahir terbaca dari NIP: ' + fmtLahir(t) + ' (bisa dikoreksi di bawah)'; if (!$('#fT', s).dataset.manual) $('#fT', s).value = t; }
  };
  $('#fK', s).onchange = prev; $('#fNip', s).oninput = prev; $('#fT', s).oninput = function () { this.dataset.manual = '1'; }; prev();
  $('#fSave', s).onclick = () => {
    const d = { nama: $('#fN', s).value, kat: kat(), wa: $('#fW', s).value, nip: $('#fNip', s).value, tgl: $('#fT', s).value, agama: $('#fA', s).value }, v = validasi(d), er = $('#fErr', s);
    const dup = S.kontak.filter(x => x.wa === v.wa && (!e || x.id !== k.id))[0]; if (dup) v.err.push('No WA sudah terdaftar atas nama ' + dup.nama);
    if (v.err.length) { er.hidden = false; er.textContent = v.err.join(' • '); return; }
    tutupSheet(); const o = { id: e ? k.id : 'tmp' + Date.now(), nama: v.nama, kat: v.kat, wa: v.wa, nip: v.nip, tgl: v.tgl, agama: v.agama, aktif: e ? k.aktif : true, dibuat: e ? k.dibuat : '' }, lama = e ? Object.assign({}, k) : null;
    opt(() => gabungKontak([o]), () => { if (e) gabungKontak([lama]); else S.kontak = S.kontak.filter(x => x.id !== o.id); },
      () => api(e ? 'kontak.ubah' : 'kontak.simpan', Object.assign({}, d, e ? { id: k.id, aktif: k.aktif } : {})), e ? 'Kontak diperbarui' : 'Kontak ditambahkan').then(r => {
        if (r.success && !e) { S.kontak = S.kontak.filter(x => x.id !== o.id); gabungKontak([r.kontak]); simpanCache(); renderSemua(); }
      });
  };
}

/* ---------- INPUT MASSAL ---------- */
const IM = { step: 'pilih', rows: [], grid: [], dup: 'lewati', sheets: [], wb: null, f: '', hasil: null, prog: '' };
const KOLOM = [['nama', 'Nama'], ['kat', 'Kategori'], ['wa', 'No WA'], ['nip', 'NIP'], ['tgl', 'Tgl Lahir'], ['agama', 'Agama']];
function gridKosong(n) { return Array.from({ length: n }, () => ({ nama: '', kat: '', wa: '', nip: '', tgl: '', agama: '' })); }
function bukaImport() { IM.step = 'pilih'; IM.rows = []; IM.grid = gridKosong(5); IM.hasil = null; IM.f = ''; IM.dup = 'lewati'; renderImport(true); }
function renderImport(baru) {
  let h = '';
  if (IM.step === 'pilih') {
    h = `<h3>Input Massal</h3><div class="card"><b>Unggah File Excel</b><p class="sub">Format .xlsx / .xls. Kolom dibaca dari nama header, urutan bebas.</p><input id="imFile" type="file" accept=".xlsx,.xls,.csv">${IM.sheets.length > 1 ? `<label>Pilih Sheet<select id="imSheet">${IM.sheets.map(n => `<option>${esc(n)}</option>`).join('')}</select></label>` : ''}<p><button class="btn sm ghost" data-a="tplXlsx" type="button">Unduh Template Excel</button></p></div>
    <div class="card"><b>Tempel dari Excel</b><p class="sub">Salin sel dari Excel lalu tempel di kotak pertama. Bisa juga diketik.</p><div class="tbl"><table id="imGrid"><thead><tr>${KOLOM.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${gridHtml()}</tbody></table></div><p><button class="btn sm ghost" data-a="imTambah" type="button">Tambah 10 baris</button></p></div>
    <div class="acts"><button class="btn ghost" data-a="tutupOv2" type="button">Batal</button><button class="btn" data-a="imLanjut" type="button">Lanjut ke Pratinjau</button></div>`;
  } else if (IM.step === 'pratinjau') {
    hitungImport(); const c = hitungRingkas();
    h = `<h3>Pratinjau & Validasi</h3><div class="chips"><button type="button" data-a="imF" data-v="" class="${IM.f === '' ? 'on' : ''}">Semua ${IM.rows.length}</button><button type="button" data-a="imF" data-v="v" class="${IM.f === 'v' ? 'on' : ''}">Valid ${c.v}</button><button type="button" data-a="imF" data-v="w" class="${IM.f === 'w' ? 'on' : ''}">Peringatan ${c.w}</button><button type="button" data-a="imF" data-v="e" class="${IM.f === 'e' ? 'on' : ''}">Error ${c.e}</button><button type="button" data-a="imF" data-v="d" class="${IM.f === 'd' ? 'on' : ''}">Duplikat ${c.d}</button></div>
    <div class="seg">${[['lewati', 'Lewati'], ['timpa', 'Timpa'], ['tambah', 'Tetap Tambahkan']].map(x => `<button type="button" data-a="imDup" data-v="${x[0]}" class="${IM.dup === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div>
    <div class="tbl"><table><thead><tr><th>#</th><th>Nama</th><th>Kategori</th><th>No WA</th><th>NIP</th><th>Tgl Lahir</th><th>Agama</th><th>Catatan</th><th></th></tr></thead><tbody id="imBody">${imBody()}</tbody></table></div>
    <div class="acts"><button class="btn ghost" data-a="imKembali" type="button">Kembali</button><button class="btn" id="imSimpan" data-a="imSimpan" type="button" ${c.v + c.w ? '' : 'disabled'}>Simpan yang Valid (${c.v + c.w})</button></div><p class="sub" id="imProg">${esc(IM.prog)}</p>`;
  } else {
    const r = IM.hasil; h = `<div style="text-align:center;display:grid;gap:10px"><div class="logo">✅</div><h3>Impor selesai</h3><p>${r.tambah + r.timpa} berhasil${r.timpa ? ' (' + r.timpa + ' ditimpa)' : ''}, ${r.lewat} dilewati, ${r.err.length} ditolak.</p></div>
    <div class="acts">${r.err.length ? '<button class="btn ghost" data-a="imErrXlsx" type="button">Unduh Baris Error (.xlsx)</button>' : ''}<button class="btn" data-a="imSelesai" type="button">Lihat Daftar Kontak</button></div>`;
  }
  if (baru) bukaSheet(h, true); else $('.sheet').innerHTML = h;
  if (IM.step === 'pilih') { const f = $('#imFile'); if (f) f.onchange = bacaFile; const sh = $('#imSheet'); if (sh) sh.onchange = () => ambilSheet(sh.value); }
}
function gridHtml() { return IM.grid.map((r, i) => `<tr>${KOLOM.map(c => `<td><input data-g="${i}" data-c="${c[0]}" value="${esc(r[c[0]])}" ${c[0] === 'tgl' ? 'placeholder="yyyy-mm-dd"' : ''}></td>`).join('')}</tr>`).join(''); }
function hitungImport() {
  const ada = {}; S.kontak.forEach(k => { ada[k.wa] = 'lama'; }); const dalam = {};
  IM.rows.forEach(r => { r.v = validasi(r); r.dup = ''; if (r.v.wa) { if (ada[r.v.wa]) r.dup = 'lama'; else if (dalam[r.v.wa]) r.dup = 'dalam'; dalam[r.v.wa] = 1; } });
}
function kelas(r) { return r.v.err.length ? 'e' : r.v.warn.length || r.dup ? 'w' : 'v'; }
function hitungRingkas() { const c = { v: 0, w: 0, e: 0, d: 0 }; IM.rows.forEach(r => { const k = kelas(r); if (k === 'e') c.e++; else if (k === 'w') c.w++; else c.v++; if (r.dup) c.d++; }); return c; }
function imBody() {
  return IM.rows.map((r, i) => ({ r, i })).filter(x => !IM.f || (IM.f === 'd' ? x.r.dup : kelas(x.r) === IM.f)).slice(0, 600).map(({ r, i }) => `<tr class="${kelas(r)}"><td>${i + 1}</td><td><input data-r="${i}" data-c="nama" value="${esc(r.nama)}"></td><td><select data-r="${i}" data-c="kat"><option${r.v.kat === 'Teman Kantor' ? ' selected' : ''}>Teman Kantor</option><option${r.v.kat === 'Lainnya' ? ' selected' : ''}>Lainnya</option></select></td><td><input data-r="${i}" data-c="wa" value="${esc(r.wa)}"></td><td><input data-r="${i}" data-c="nip" value="${esc(r.nip)}"></td><td><input data-r="${i}" data-c="tgl" value="${esc(r.v.tgl || r.tgl)}"></td><td><select data-r="${i}" data-c="agama">${opsiAgama(r.v.agama)}</select></td><td style="white-space:normal;min-width:160px;font-size:12px">${r.v.err.map(x => '❌ ' + esc(x)).concat(r.v.warn.map(x => '⚠️ ' + esc(x))).concat(r.dup ? ['🔁 Duplikat ' + (r.dup === 'lama' ? 'data lama' : 'dalam daftar')] : []).join('<br>')}</td><td><button class="ibtn" data-a="imHapus" data-i="${i}" type="button" aria-label="Hapus baris">🗑</button></td></tr>`).join('');
}
function segarImport() { const c = hitungRingkas(); $('#imBody').innerHTML = imBody(); const b = $('#imSimpan'); b.textContent = `Simpan yang Valid (${c.v + c.w})`; b.disabled = !(c.v + c.w); $$('.chips button').forEach((x, n) => { x.textContent = ['Semua ' + IM.rows.length, 'Valid ' + c.v, 'Peringatan ' + c.w, 'Error ' + c.e, 'Duplikat ' + c.d][n]; }); }
function pakaiBaris(arr) { IM.rows = arr.filter(r => Object.values(r).some(v => String(v || '').trim() !== '')).map((r, i) => Object.assign({ nama: '', kat: '', wa: '', nip: '', tgl: '', agama: '' }, r, { i })); if (!IM.rows.length) { toast('Tidak ada baris data.'); return false; } IM.f = ''; IM.step = 'pratinjau'; renderImport(); return true; }
function bacaFile() {
  const f = this.files[0]; if (!f) return; if (!window.XLSX) { toast('Pustaka Excel belum termuat. Periksa koneksi internet.'); return; }
  const rd = new FileReader(); rd.onload = e => { try { IM.wb = XLSX.read(e.target.result, { type: 'array', cellDates: true }); IM.sheets = IM.wb.SheetNames; if (IM.sheets.length > 1) { renderImport(); $('#imSheet').value = IM.sheets[0]; toast('Pilih sheet, lalu pilih file lagi bila perlu'); ambilSheet(IM.sheets[0], true); } else ambilSheet(IM.sheets[0]); } catch (er) { toast('File tidak dapat dibaca.'); } }; rd.readAsArrayBuffer(f);
}
function ambilSheet(nama, tunda) {
  if (tunda) return; const js = XLSX.utils.sheet_to_json(IM.wb.Sheets[nama], { defval: '', raw: true }), pet = { nama: ['nama'], kat: ['kategori'], wa: ['no wa', 'wa', 'no hp', 'hp', 'whatsapp', 'no whatsapp', 'telepon'], nip: ['nip'], tgl: ['tgl lahir', 'tanggal lahir', 'lahir'], agama: ['agama'] };
  const arr = js.map(r => { const o = {}, kk = {}; Object.keys(r).forEach(k => { kk[String(k).trim().toLowerCase()] = r[k]; }); Object.keys(pet).forEach(f => { for (const n of pet[f]) if (kk[n] !== undefined) { o[f] = kk[n]; break; } }); if (o.tgl instanceof Date) o.tgl = parseTgl(o.tgl); return o; });
  pakaiBaris(arr);
}
async function simpanImport() {
  const b = $('#imSimpan'); b.disabled = true; const sah = IM.rows.filter(r => !r.v.err.length), err = IM.rows.filter(r => r.v.err.length).map(r => ({ r, pesan: r.v.err.join(', ') }));
  const hasil = { tambah: 0, timpa: 0, lewat: 0, err }; const ch = 100;
  for (let i = 0; i < sah.length; i += ch) {
    IM.prog = 'Memproses ' + Math.min(i + ch, sah.length) + ' dari ' + sah.length + ' baris…'; const p = $('#imProg'); if (p) p.textContent = IM.prog;
    const r = await api('import.simpan', { dup: IM.dup, rows: sah.slice(i, i + ch).map(x => ({ i: x.i, nama: x.nama, kat: x.v.kat, wa: x.wa, nip: x.nip, tgl: x.tgl, agama: x.agama })) });
    if (!r.success) { toast(r.message || 'Impor terhenti.'); IM.prog = 'Terhenti: ' + (r.message || '') + '. Data yang sudah masuk tetap tersimpan.'; if (hasil.tambah + hasil.timpa) { simpanCache(); renderSemua(); } renderImport(); return; }
    hasil.tambah += r.tambah; hasil.timpa += r.timpa; hasil.lewat += r.lewat; r.ditolak.forEach(d => hasil.err.push({ r: IM.rows.filter(x => x.i === d.i)[0] || {}, pesan: d.pesan })); gabungKontak(r.kontak);
  }
  IM.hasil = hasil; IM.step = 'hasil'; simpanCache(); renderSemua(); renderImport();
}
function unduhXlsx(nama, judul, baris) { if (!window.XLSX) { toast('Pustaka Excel belum termuat.'); return; } const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(baris), judul); XLSX.writeFile(wb, nama); }

/* ---------- LAPORAN ---------- */
function donut(items) {
  const tot = items.reduce((a, x) => a + x[1], 0); if (!tot) return '<div class="empty">Belum ada data</div>'; let acc = 0;
  const g = items.map(x => { const a = acc / tot * 100; acc += x[1]; return `${x[2]} ${a}% ${acc / tot * 100}%`; }).join(',');
  return `<div class="donut"><div class="c" style="background:conic-gradient(${g})"></div><div class="lg">${items.map(x => `<div><i style="background:${x[2]}"></i>${esc(x[0])}: <b>${x[1]}</b> (${Math.round(x[1] / tot * 100)}%)</div>`).join('')}</div></div>`;
}
function statusTahunIni(id) { const y = todayJkt().y, l = S.log.filter(x => x.id === id && x.th === y && x.st !== 'Dilewati')[0]; return l ? l.st : 'Belum'; }
function renderLaporan() {
  $('#v-laporan').innerHTML = `<div class="seg">${[['grafik', 'Grafik'], ['tabel', 'Tabel'], ['log', 'Log Kirim']].map(x => `<button type="button" data-a="lpT" data-v="${x[0]}" class="${LP.t === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div><div id="lpBody" style="display:grid;gap:14px"></div>`; lpBody();
}
function lpBody() {
  const el = $('#lpBody'), y = todayJkt().y;
  if (LP.t === 'grafik') {
    const bln = Array(12).fill(0); S.kontak.filter(k => k.aktif).forEach(k => { bln[+k.tgl.split('-')[1] - 1]++; }); const mx = Math.max(1, ...bln);
    const bb = Array.from({ length: 12 }, () => [0, 0]); S.log.filter(l => l.th === y).forEach(l => { const m = +l.t.slice(5, 7) - 1; if (l.st === 'Berhasil') bb[m][0]++; else if (l.st === 'Gagal') bb[m][1]++; }); const mb = Math.max(1, ...bb.map(x => x[0] + x[1]));
    const tahun = {}; S.log.forEach(l => { tahun[l.th] = tahun[l.th] || [0, 0]; if (l.st === 'Berhasil') tahun[l.th][0]++; else if (l.st === 'Gagal') tahun[l.th][1]++; });
    const kat = [0, 0]; S.kontak.forEach(k => { kat[k.kat === 'Lainnya' ? 1 : 0]++; });
    el.innerHTML = `<div class="charts"><div class="card wide"><h2>Jumlah Ulang Tahun per Bulan</h2><div class="bars">${bln.map((n, i) => `<div><b>${n || ''}</b><i style="height:${Math.round(n / mx * 70)}%"></i><span>${BLN[i].slice(0, 3)}</span></div>`).join('')}</div></div>
    <div class="card"><h2>Rasio Berhasil vs Gagal</h2><div class="seg" style="margin:8px 0"><button type="button" data-a="lpR" data-v="bulan" class="${LP.rasio === 'bulan' ? 'on' : ''}">Per Bulan</button><button type="button" data-a="lpR" data-v="tahun" class="${LP.rasio === 'tahun' ? 'on' : ''}">Per Tahun</button></div>
    ${LP.rasio === 'bulan' ? `<div class="bars">${bb.map((x, i) => `<div><b>${x[0] + x[1] || ''}</b><i style="height:${Math.round(x[1] / mb * 70)}%;background:#DC2626;border-radius:6px 6px 0 0"></i><i style="height:${Math.round(x[0] / mb * 70)}%;background:#16A34A;border-radius:${x[1] ? 0 : '6px 6px'} 0 0"></i><span>${BLN[i].slice(0, 3)}</span></div>`).join('')}</div><p class="sub">Tahun ${y} • hijau berhasil, merah gagal</p>` : Object.keys(tahun).sort().reverse().map(t => `<div style="margin-bottom:10px"><b>${t}</b>${donut([['Berhasil', tahun[t][0], '#16A34A'], ['Gagal', tahun[t][1], '#DC2626']])}</div>`).join('') || '<div class="empty">Belum ada log pengiriman</div>'}</div>
    <div class="card"><h2>Komposisi Kontak per Kategori</h2>${donut([['Teman Kantor', kat[0], '#F97316'], ['Lainnya', kat[1], '#FBBF24']])}</div></div>`;
  } else if (LP.t === 'tabel') {
    const f = LP.ft, q = f.q.toLowerCase(), rows = S.kontak.map(k => ({ k, bln: +k.tgl.split('-')[1], st: statusTahunIni(k.id) })).filter(x => (!q || x.k.nama.toLowerCase().indexOf(q) > -1) && (!f.kat || x.k.kat === f.kat) && (!f.bln || x.bln === +f.bln) && (!f.st || x.st === f.st));
    el.innerHTML = `<input id="tQ" type="search" placeholder="Cari nama" value="${esc(f.q)}"><div class="g2"><select data-a="tF" data-f="kat"><option value="">Semua kategori</option><option${f.kat === 'Teman Kantor' ? ' selected' : ''}>Teman Kantor</option><option${f.kat === 'Lainnya' ? ' selected' : ''}>Lainnya</option></select><select data-a="tF" data-f="bln"><option value="">Semua bulan</option>${BLN.map((b, i) => `<option value="${i + 1}"${+f.bln === i + 1 ? ' selected' : ''}>${b}</option>`).join('')}</select><select data-a="tF" data-f="st"><option value="">Semua status kirim</option>${['Berhasil', 'Gagal', 'Belum'].map(s => `<option${f.st === s ? ' selected' : ''}>${s}</option>`).join('')}</select><button class="btn" data-a="unduhTabel" type="button">Unduh Excel (.xlsx)</button></div>
    <div class="tbl"><table><thead><tr><th>Nama</th><th>Kategori</th><th>Agama</th><th>Tgl Lahir</th><th>Status Kirim ${y}</th></tr></thead><tbody>${rows.slice(0, 500).map(x => `<tr><td>${esc(x.k.nama)}</td><td>${esc(x.k.kat)}</td><td>${esc(x.k.agama || '-')}</td><td>${fmtLahir(x.k.tgl)}</td><td><span class="pill ${x.st === 'Berhasil' ? 'ok' : x.st === 'Gagal' ? 'bad' : 'mut'}">${x.st}</span></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Tidak ada data</td></tr>'}</tbody></table></div><p class="sub">${rows.length} baris</p>`;
    LP.rows = rows;
  } else {
    const f = LP.fl, rows = S.log.filter(l => (!f.st || l.st === f.st) && (!f.a || l.t.slice(0, 10) >= f.a) && (!f.b || l.t.slice(0, 10) <= f.b));
    el.innerHTML = `<div class="g2"><select data-a="lF" data-f="st"><option value="">Semua status</option>${['Berhasil', 'Gagal', 'Dilewati'].map(s => `<option${f.st === s ? ' selected' : ''}>${s}</option>`).join('')}</select><div class="g2"><input type="date" data-a="lF" data-f="a" value="${esc(f.a)}"><input type="date" data-a="lF" data-f="b" value="${esc(f.b)}"></div></div><button class="btn sm ghost" data-a="unduhLog" type="button">Unduh Excel (.xlsx)</button>
    <div class="list">${rows.slice(0, 200).map(l => `<div class="row" style="grid-template-columns:1fr auto"><div><div class="n">${esc(l.nama)} <span class="pill ${l.st === 'Berhasil' ? 'ok' : l.st === 'Gagal' ? 'bad' : 'warn'}">${l.st}</span></div><div class="m">${esc(l.t)} • ${tampilWa(l.wa)} • ${l.th}</div><details><summary class="m">Respons API</summary><div class="m" style="word-break:break-all">${esc(l.rs)}</div></details></div>${l.st === 'Gagal' ? `<button class="btn sm" data-a="ulang" data-id="${esc(l.id)}" type="button">Kirim Ulang</button>` : ''}</div>`).join('') || '<div class="empty">Belum ada riwayat pengiriman</div>'}</div>`;
    LP.logRows = rows;
  }
}

/* ---------- PENGATURAN ---------- */
function renderSet() {
  const s = S.set, st = S.status;
  $('#v-set').innerHTML = `<div class="card" style="display:grid;gap:12px"><b>Jadwal & Pengirim</b><div class="g2"><label>Jam kirim (WIB)<input id="sJam" type="time" value="${esc(s.JAM_KIRIM || '07:00')}"></label><label>Nama pengirim<input id="sNama" value="${esc(s.NAMA_PENGIRIM || '')}"></label></div><div class="sw"><div><b>Mode uji coba</b><br><small class="sub">Jika ON, pesan hanya dikirim ke nomor admin</small></div><input id="sUji" type="checkbox" ${s.MODE_UJI === 'ON' ? 'checked' : ''}></div></div>
  <div class="card" style="display:grid;gap:12px"><b>Template 1 · selain Islam atau agama kosong</b><textarea id="sTpl" spellcheck="false">${esc(s.TEMPLATE || '')}</textarea><small class="sub">[NAMA] diganti nama kontak, [PENGIRIM] diganti nama pengirim.</small></div>
  <div class="card" style="display:grid;gap:12px"><b>Template 2 · agama Islam</b><textarea id="sTpl2" spellcheck="false">${esc(s.TEMPLATE_ISLAM || '')}</textarea><small class="sub">Dikirim otomatis ke kontak yang agamanya Islam.</small></div>
  <div class="card" style="display:grid;gap:12px"><b>WhatsApp Gateway (Fonnte)</b><label>Token Fonnte<input id="sTok" type="text" style="-webkit-text-security:disc" autocomplete="off" spellcheck="false" placeholder="${st.tokenAda ? esc(st.tokenMask) + ' (kosongkan bila tidak diubah)' : 'Tempel token Fonnte'}"><small>Disimpan di Script Properties server, tidak pernah ditampilkan utuh.</small></label><label>Nomor WA admin (untuk uji coba)<input id="sAdm" inputmode="tel" value="${esc(st.adminWa ? '0' + st.adminWa.slice(2) : '')}" placeholder="08xx"></label></div>
  <div class="acts"><button class="btn ghost" data-a="pratinjau" type="button">Pratinjau Ucapan</button><button class="btn ghost" data-a="ujiKirim" type="button">Kirim Uji Coba</button><button class="btn" data-a="simpanSet" type="button">Simpan Pengaturan</button></div>
  <div class="card"><p class="sub" style="margin:0 0 8px">Masuk sebagai ${esc(st.adminEmail || '')}</p><button class="btn ghost sm" data-a="keluar" type="button">Keluar</button></div>`;
}
const pesanContoh = (nama, kunci) => (S.set[kunci] || '').replace(/\[NAMA\]/g, nama).replace(/\[PENGIRIM\]/g, S.set.NAMA_PENGIRIM || '');

/* ---------- aksi (delegasi klik) ---------- */
const ACT = {
  tutupOv: (b, e) => { if (e.target === b) tutupSheet(); }, tutupOv2: () => tutupSheet(),
  tambah: () => { const s = bukaSheet('<h3>Tambah Kontak</h3><div class="menu"><button data-a="formBaru" type="button">👤 Input Satuan</button><button data-a="imBuka" type="button">📥 Input Massal</button></div>'); },
  formBaru: () => { tutupSheet(); formKontak(); }, imBuka: () => bukaImport(),
  keKontak: (b, e) => { e.preventDefault(); show('kontak'); },
  pilih: () => { F.sel = !F.sel; F.ids = {}; renderKontak(); },
  fKat: b => { F.kat = b.dataset.v; renderKontak(); }, fSt: b => { F.st = b.dataset.v; renderKontak(); },
  cek: b => { const id = b.dataset.id; if (F.ids[id]) delete F.ids[id]; else F.ids[id] = 1; renderKList(); },
  menu: b => { const k = S.kontak.filter(x => x.id === b.dataset.id)[0]; if (!k) return; bukaSheet(`<h3>${esc(k.nama)}</h3><div class="menu"><button data-a="edit" data-id="${k.id}" type="button">✏️ Edit</button><button data-a="toggle" data-id="${k.id}" type="button">${k.aktif ? '⏸ Nonaktifkan' : '▶️ Aktifkan'}</button><button data-a="hapus" data-id="${k.id}" type="button" style="color:#DC2626">🗑 Hapus</button></div>`); },
  edit: b => { const k = S.kontak.filter(x => x.id === b.dataset.id)[0]; tutupSheet(); formKontak(k); },
  toggle: b => { const k = S.kontak.filter(x => x.id === b.dataset.id)[0], lama = k.aktif; tutupSheet(); opt(() => { k.aktif = !lama; }, () => { k.aktif = lama; }, () => api('kontak.ubah', { id: k.id, aktif: !lama }), !lama ? 'Kontak diaktifkan' : 'Kontak dinonaktifkan'); },
  hapus: async b => { const k = S.kontak.filter(x => x.id === b.dataset.id)[0]; tutupSheet(); if (!await konfirmasi('Hapus ' + k.nama + '?', 'Hapus')) return; const snap = S.kontak.slice(); opt(() => { S.kontak = S.kontak.filter(x => x.id !== k.id); }, () => { S.kontak = snap; }, () => api('kontak.massal', { ids: [k.id], op: 'hapus' }), 'Kontak dihapus'); },
  bulk: async b => { const ids = Object.keys(F.ids), op = b.dataset.v; if (!ids.length) return; if (!await konfirmasi((op === 'hapus' ? 'Hapus ' : 'Nonaktifkan ') + ids.length + ' kontak?', op === 'hapus' ? 'Hapus' : 'Nonaktifkan')) return; const snap = JSON.stringify(S.kontak); F.ids = {}; F.sel = false; opt(() => { S.kontak = op === 'hapus' ? S.kontak.filter(x => ids.indexOf(x.id) < 0) : S.kontak.map(x => ids.indexOf(x.id) > -1 ? Object.assign({}, x, { aktif: false }) : x); }, () => { S.kontak = JSON.parse(snap); }, () => api('kontak.massal', { ids, op }), ids.length + ' kontak diproses'); },
  ulang: async b => { b.disabled = true; toast('Mengirim ulang…'); const r = await api('log.kirimUlang', { id: b.dataset.id }); if (r.baris) { S.log.unshift(r.baris); simpanCache(); renderSemua(); } toast(r.message || (r.success ? 'Terkirim' : 'Gagal')); },
  tplXlsx: () => unduhXlsx('template-kontak.xlsx', 'Kontak', [{ Nama: 'Budi Santoso', Kategori: 'Teman Kantor', 'No WA': '081234567890', NIP: '198503171234567890', 'Tgl Lahir': '', Agama: 'Islam' }, { Nama: 'Siti Aminah', Kategori: 'Lainnya', 'No WA': '081298765432', NIP: '', 'Tgl Lahir': '1990-07-21', Agama: 'Kristen' }]),
  imTambah: () => { IM.grid = IM.grid.concat(gridKosong(10)); $('#imGrid tbody').innerHTML = gridHtml(); },
  imLanjut: () => pakaiBaris(IM.grid.map(r => Object.assign({}, r))),
  imF: b => { IM.f = b.dataset.v; renderImport(); }, imDup: b => { IM.dup = b.dataset.v; renderImport(); },
  imKembali: () => { IM.step = 'pilih'; renderImport(); }, imHapus: b => { IM.rows.splice(+b.dataset.i, 1); segarImport(); },
  imSimpan: () => simpanImport(),
  imErrXlsx: () => unduhXlsx('baris-error-import.xlsx', 'Error', IM.hasil.err.map(x => ({ Nama: x.r.nama, Kategori: x.r.kat, 'No WA': x.r.wa, NIP: x.r.nip, 'Tgl Lahir': x.r.tgl, Agama: x.r.agama, Error: x.pesan }))),
  imSelesai: () => { tutupSheet(); show('kontak'); },
  lpT: b => { LP.t = b.dataset.v; renderLaporan(); }, lpR: b => { LP.rasio = b.dataset.v; lpBody(); },
  unduhTabel: () => unduhXlsx('laporan-kontak.xlsx', 'Kontak', (LP.rows || []).map(x => ({ Nama: x.k.nama, Kategori: x.k.kat, 'Tgl Lahir': x.k.tgl, 'No WA': x.k.wa, NIP: x.k.nip, Agama: x.k.agama || '', 'Status Aktif': x.k.aktif ? 'Ya' : 'Tidak', ['Status Kirim ' + todayJkt().y]: x.st }))),
  unduhLog: () => unduhXlsx('log-pengiriman.xlsx', 'Log', (LP.logRows || []).map(l => ({ Timestamp: l.t, Nama: l.nama, 'No WA': l.wa, Tahun: l.th, Status: l.st, 'Respons API': l.rs }))),
  pratinjau: () => { const s = bukaSheet(`<h3>Pratinjau Ucapan</h3><b>Template 1 · selain Islam / kosong</b><div class="msg">${esc(pesanContoh('Budi', 'TEMPLATE'))}</div><b>Template 2 · Islam</b><div class="msg">${esc(pesanContoh('Ahmad', 'TEMPLATE_ISLAM'))}</div><div class="acts"><button class="btn ghost" data-a="tutupOv2" type="button">Tutup</button><button class="btn" data-a="ujiKirim" type="button">Kirim Tes ke WhatsApp</button></div>`); },
  ujiKirim: async b => { b.disabled = true; toast('Mengirim uji coba…'); const r = await api('uji.kirim'); b.disabled = false; toast(r.message || 'Selesai'); },
  simpanSet: async b => {
    const d = { JAM_KIRIM: $('#sJam').value, NAMA_PENGIRIM: $('#sNama').value, MODE_UJI: $('#sUji').checked ? 'ON' : 'OFF', TEMPLATE: $('#sTpl').value, TEMPLATE_ISLAM: $('#sTpl2').value }, rah = {}, tok = $('#sTok').value.trim(), adm = $('#sAdm').value.trim();
    if (tok) rah.FONNTE_TOKEN = tok; if (adm && hp62(adm) !== S.status.adminWa) rah.ADMIN_WA = adm;
    b.disabled = true; const r = await api('pengaturan.simpan', d); if (!r.success) { b.disabled = false; toast(r.message); return; } S.set = r.set;
    if (Object.keys(rah).length) { const r2 = await api('rahasia.simpan', rah); if (!r2.success) { b.disabled = false; toast(r2.message); return; } S.status = Object.assign({}, S.status, r2.status); }
    simpanCache(); b.disabled = false; renderSet(); toast('Pengaturan disimpan');
  },
  keluar: () => keluar()
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.tagName === 'SELECT' || (b.tagName === 'INPUT' && b.type !== 'checkbox')) return; const f = ACT[b.dataset.a]; if (f) f(b, e); });
document.addEventListener('change', e => {
  const t = e.target, a = t.dataset && t.dataset.a;
  if (a === 'tF') { LP.ft[t.dataset.f] = t.value; lpBody(); } else if (a === 'lF') { LP.fl[t.dataset.f] = t.value; lpBody(); }
  else if (t.dataset && t.dataset.r !== undefined) { IM.rows[+t.dataset.r][t.dataset.c] = t.value; segarImport(); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'kQ') { F.q = t.value; renderKList(); } else if (t.id === 'tQ') { LP.ft.q = t.value; lpBody(); const q = $('#tQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  else if (t.dataset && t.dataset.g !== undefined) IM.grid[+t.dataset.g][t.dataset.c] = t.value;
});
document.addEventListener('paste', e => {
  const t = e.target; if (!t.dataset || t.dataset.g === undefined) return; const tx = (e.clipboardData || window.clipboardData).getData('text'); if (tx.indexOf('\t') < 0 && tx.indexOf('\n') < 0) return;
  e.preventDefault(); const lines = tx.replace(/\r/g, '').split('\n').filter((l, i, a) => l !== '' || i < a.length - 1), c0 = KOLOM.findIndex(c => c[0] === t.dataset.c); let r0 = +t.dataset.g;
  lines.forEach((ln, i) => { while (IM.grid.length <= r0 + i) IM.grid.push(gridKosong(1)[0]); ln.split('\t').forEach((v, j) => { if (c0 + j < KOLOM.length) IM.grid[r0 + i][KOLOM[c0 + j][0]] = v.trim(); }); });
  $('#imGrid tbody').innerHTML = gridHtml();
});
const _segar = segarImport; segarImport = function () { hitungImport(); _segar(); };

/* ---------- navigasi & render ---------- */
const JUDUL = { home: 'Birthday Assistant', kontak: 'Kontak', laporan: 'Laporan', set: 'Pengaturan' }, RENDER = { home: renderHome, kontak: renderKontak, laporan: renderLaporan, set: renderSet };
function show(t) { tab = t; $$('.view').forEach(v => { v.hidden = v.id !== 'v-' + t; }); $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); $('#fab').hidden = t !== 'kontak'; $('#barTitle').textContent = JUDUL[t]; if (dirty[t]) { dirty[t] = false; RENDER[t](); } window.scrollTo(0, 0); }
function renderSemua() { dirty = { home: true, kontak: true, laporan: true, set: true }; if (!ready) return; dirty[tab] = false; RENDER[tab](); }
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.t); });
$('#fab').addEventListener('click', () => ACT.tambah());
$('#btnRefresh').addEventListener('click', async () => { await muatBoot(true); toast('Data disegarkan'); });

/* ---------- login / sesi / boot ---------- */
function expDari(tok) { try { let b = String(tok).split('.')[0].replace(/-/g, '+').replace(/_/g, '/'); b += '='.repeat((4 - b.length % 4) % 4); return JSON.parse(atob(b)).x; } catch (e) { return 0; } }
function keluar() { try { localStorage.removeItem(LS); } catch (e) { } if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); S = { token: '', exp: 0, kontak: [], log: [], set: {}, status: {} }; ready = false; tutupSheet(); $('#app').hidden = true; $('#scrDenied').hidden = true; $('#scrLogin').hidden = false; initLogin(); }
let gisOk = false;
async function initLogin() {
  const msg = $('#loginMsg'); msg.textContent = '';
  if (!GAS || /TEMPEL_URL/.test(GAS)) { msg.textContent = 'Konfigurasi belum lengkap: isi GAS_URL di js/config.js.'; return; }
  try {
    const j = await (await fetch(GAS + '?action=authConfig')).json(); if (!j.clientId) { msg.textContent = 'GOOGLE_CLIENT_ID belum diatur di backend.'; return; }
    let n = 0; while (!(window.google && google.accounts) && n++ < 50) await new Promise(r => setTimeout(r, 100));
    if (!(window.google && google.accounts)) { msg.textContent = 'Tidak dapat memuat Google Sign-In. Periksa koneksi.'; return; }
    google.accounts.id.initialize({ client_id: j.clientId, callback: onCred, auto_select: false }); $('#gbtn').innerHTML = '';
    google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'id', width: 280 });
  } catch (e) { msg.textContent = 'Tidak dapat terhubung ke server.'; }
}
async function onCred(resp) {
  const msg = $('#loginMsg'); msg.textContent = 'Memeriksa akun…';
  try {
    const j = await (await fetch(GAS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'auth.login', idToken: resp.credential }) })).json();
    if (j.success) { S.token = j.token; S.exp = expDari(j.token); simpanCache(); mulai(); }
    else if (j.code === 'DITOLAK') { $('#scrLogin').hidden = true; $('#scrDenied').hidden = false; $('#deniedEmail').textContent = 'Masuk sebagai: ' + j.email; }
    else msg.textContent = j.message || 'Gagal masuk.';
  } catch (e) { msg.textContent = 'Tidak dapat terhubung ke server.'; }
}
$('#btnGanti').addEventListener('click', keluar);
function mulai() { $('#scrLogin').hidden = true; $('#scrDenied').hidden = true; $('#app').hidden = false; ready = true; renderSemua(); if (!S.kontak.length && !Object.keys(S.set).length) $('#v-home').innerHTML = '<div class="sk"></div><div class="sk"></div><div class="sk"></div>'; show(tab); muatBoot(); }
let lastBoot = 0;
async function muatBoot() {
  const r = await api('boot'); if (!r.success) { if (r.message) toast(r.message); return; } lastBoot = Date.now();
  if (pend > 0) return;                                   // jangan menimpa perubahan optimistic yang masih berjalan
  const baru = JSON.stringify([r.kontak, r.log, r.set, r.status]);
  if (baru !== JSON.stringify([S.kontak, S.log, S.set, S.status])) { S.kontak = r.kontak; S.log = r.log; S.set = r.set; S.status = r.status; simpanCache(); renderSemua(); }
  else if (!$('#v-home').children.length || $('#v-home .sk')) renderSemua();
}
let hariRender = 0;
setInterval(() => { if (document.visibilityState !== 'visible' || !ready) return; const d = todayJkt().d; if (tab === 'home') { if (hariRender && hariRender !== d) renderHome(); hariRender = d; tick(); } }, 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ready && Date.now() - lastBoot > 60000) muatBoot(); });

/* ---------- start ---------- */
try { const c = JSON.parse(localStorage.getItem(LS) || 'null'); if (c && c.token && c.exp > Date.now()) { S = Object.assign(S, c); mulai(); } else if (c) localStorage.removeItem(LS); } catch (e) { }
if (!ready) { $('#scrLogin').hidden = false; initLogin(); }
})();
