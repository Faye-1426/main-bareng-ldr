import { mode, createRoom, openRoom } from './net.js';
import { BASE, CATS } from './cards.js';

/* ---------- util ---------- */
const $ = s => document.querySelector(s);
const mkStore = st => ({
  get(k, d) { try { const v = st.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { st.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { st.removeItem(k); } catch (e) {} }
});
const local = mkStore(localStorage);
const session = mkStore(sessionStorage);
// Di mode uji lokal, dua tab berbagi localStorage, jadi identitas disimpan per tab.
const idStore = mode === 'local' ? session : local;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const myId = idStore.get('ldr-id', null) || (() => { const id = rid(); idStore.set('ldr-id', id); return id; })();
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from({ length: 5 }, () => ALPH[Math.floor(Math.random() * ALPH.length)]).join('');
const other = r => (r === 'host' ? 'guest' : 'host');
const markOf = r => (r === 'host' ? 'X' : 'O');
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
function armed(btn, fn) {
  btn.addEventListener('click', () => {
    if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; fn(); return; }
    btn.dataset.armed = '1'; btn.dataset.label = btn.textContent; btn.textContent = 'Yakin? Klik lagi';
    setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 3000);
  });
}

/* ---------- state ---------- */
let conn = null, unsub = null, code = '', role = '', room = null, latest = null;
const pname = r => (room && room.players && room.players[r] && room.players[r].name) || (r === 'host' ? 'Host' : 'Pasangan');
const partner = () => pname(other(role));

const newBingo = round => ({ round, phase: 'setup', ready: { host: false, guest: false }, called: [], turn: 'host', lines: { host: 0, guest: 0 }, spun: { host: 0, guest: 0 }, winner: '' });
const newTTT = () => ({ cells: '.'.repeat(81), small: '.'.repeat(9), turn: 'X', active: -1, winner: '', last: -1, prev: '', lastBy: '' });
const newRoomData = name => ({
  created: Date.now(), game: '', settings: { bmode: 'line', tmode: 'small' },
  players: { host: { id: myId, name, online: true } },
  bingo: newBingo(0), ttt: newTTT(), queue: [], custom: [], used: {}
});
// Firebase membuang array/objek kosong; lengkapi lagi supaya kode aman.
function norm(r) {
  if (!r) return r;
  r.players = r.players || {};
  r.settings = Object.assign({ bmode: 'line', tmode: 'small' }, r.settings || {});
  r.game = r.game || '';
  r.bingo = Object.assign(newBingo(0), r.bingo || {});
  const b = r.bingo;
  b.called = b.called || []; b.ready = b.ready || {}; b.lines = b.lines || {}; b.spun = b.spun || {};
  r.ttt = Object.assign(newTTT(), r.ttt || {});
  r.queue = (r.queue || []).map(q => Object.assign({ k: '', text: '', theta: 0, state: 'ready', spunAt: 0, why: '', title: '' }, q));
  r.custom = r.custom || [];
  r.used = r.used || {};
  return r;
}
async function act(fn) {
  if (!conn) return false;
  try {
    return await conn.tx(cur => {
      if (cur === null || cur === undefined) return null;
      norm(cur);
      return fn(cur) === false ? undefined : cur;
    });
  } catch (e) { console.error(e); toast('Koneksi bermasalah, coba lagi.'); return false; }
}

/* ---------- home / join ---------- */
const nameIn = $('#nameIn'), codeIn = $('#codeIn'), homeErr = $('#homeErr');
nameIn.value = local.get('ldr-name', '');
if (mode === 'local') $('#localBadge').hidden = false;
const getName = () => {
  const n = nameIn.value.trim();
  if (!n) { homeErr.textContent = 'Isi namamu dulu, ya.'; nameIn.focus(); return ''; }
  local.set('ldr-name', n); return n;
};
function setBusy(b) { $('#createBtn').disabled = b; $('#joinBtn').disabled = b; }

async function connect(c) {
  conn = await openRoom(c);
  return new Promise(res => {
    let first = true;
    unsub = conn.subscribe(v => {
      latest = v;
      if (first) { first = false; res(v); return; }
      onRoom(v);
    });
  });
}
async function disconnect() {
  if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
  if (conn) { try { await conn.leave(); } catch (e) {} conn = null; }
  room = null; role = ''; code = '';
}

$('#createBtn').addEventListener('click', async () => {
  homeErr.textContent = ''; const name = getName(); if (!name) return;
  setBusy(true);
  try {
    let c = '';
    for (let i = 0; i < 6 && !c; i++) { const t = genCode(); if (await createRoom(t, newRoomData(name))) c = t; }
    if (!c) throw new Error('no code');
    await enter(c, name);
  } catch (e) { console.error(e); homeErr.textContent = 'Gagal membuat room. Cek koneksi atau config Firebase.'; await disconnect(); }
  setBusy(false);
});
async function joinFromForm() {
  homeErr.textContent = ''; const name = getName(); if (!name) return;
  const c = codeIn.value.trim().toUpperCase();
  if (c.length !== 5) { homeErr.textContent = 'Kode room terdiri dari 5 karakter.'; codeIn.focus(); return; }
  setBusy(true); await enter(c, name); setBusy(false);
}
$('#joinBtn').addEventListener('click', joinFromForm);
codeIn.addEventListener('keydown', e => { if (e.key === 'Enter') joinFromForm(); });

async function enter(c, name) {
  try {
    const v = await connect(c);
    if (!v) { homeErr.textContent = `Room ${c} tidak ditemukan.`; await disconnect(); return; }
    norm(v);
    let assigned = '';
    if (v.players.host && v.players.host.id === myId) {
      assigned = 'host';
    } else {
      await act(r => {
        const g = r.players.guest;
        if (r.players.host && r.players.host.id === myId) { assigned = 'host'; return false; }
        if (!g || !g.id || g.id === myId || !g.online) { r.players.guest = { id: myId, name, online: true }; assigned = 'guest'; return; }
        assigned = ''; return false;
      });
    }
    if (!assigned) { homeErr.textContent = 'Room ini sudah berisi dua orang.'; await disconnect(); return; }
    code = c; role = assigned;
    if (role === 'host') await act(r => { r.players.host.online = true; });
    conn.presence(role);
    session.set('ldr-sess', { code, name });
    history.replaceState(null, '', `?room=${code}`);
    $('#home').hidden = true; $('#roomv').hidden = false;
    onRoom(latest);
  } catch (e) { console.error(e); homeErr.textContent = 'Gagal tersambung. Cek koneksi atau config Firebase.'; await disconnect(); }
}

$('#leaveBtn').addEventListener('click', async () => { session.del('ldr-sess'); await disconnect(); history.replaceState(null, '', location.pathname); showHome(); });
function showHome(msg) { $('#roomv').hidden = true; $('#ov').hidden = true; $('#home').hidden = false; homeErr.textContent = msg || ''; }

$('#shareBtn').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?room=${code}`;
  const text = `Ayo main bareng! Kode room: ${code}`;
  if (navigator.share) { try { await navigator.share({ title: 'Main Bareng LDR', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Link disalin!'); } catch (e) { toast(url); }
});

/* ---------- room render ---------- */
function onRoom(v) {
  if (!role) return;
  if (!v) { session.del('ldr-sess'); disconnect(); showHome('Room sudah tidak ada.'); return; }
  room = norm(v);
  const me = room.players[role];
  if (!me) return; // data join belum sampai
  if (me.id !== myId) { session.del('ldr-sess'); disconnect(); showHome('Kamu keluar dari room karena ada orang lain yang masuk menggantikanmu.'); return; }
  render();
}

function render() {
  $('#rcode').textContent = code;
  const pl = ['host', 'guest'].map(r => {
    const p = room.players[r];
    if (!p) return `<li><span class="dot"></span>Menunggu pasangan bergabung…</li>`;
    return `<li><span class="dot ${p.online ? 'on' : ''}"></span>${esc(p.name)} · ${markOf(r)}${r === role ? ' (kamu)' : ''}${r === 'host' ? ' · host' : ''}</li>`;
  });
  $('#players').innerHTML = pl.join('');

  const isHost = role === 'host';
  document.querySelectorAll('#gameTabs .tab').forEach(b => {
    b.setAttribute('aria-pressed', String(room.game === b.dataset.game));
    b.disabled = !isHost;
    b.title = isHost ? '' : 'Hanya host yang bisa memilih game';
  });
  $('#bmode').value = room.settings.bmode; $('#tmode').value = room.settings.tmode;
  $('#bmode').disabled = $('#tmode').disabled = !isHost;
  $('#bmodeWrap').hidden = room.game !== 'bingo';
  $('#tmodeWrap').hidden = room.game !== 'ttt';

  $('#waitV').hidden = !!room.game;
  if (!room.game) {
    $('#waitTitle').textContent = isHost ? 'Pilih game di atas' : `Menunggu ${pname('host')} memilih game`;
    $('#waitText').textContent = room.players.guest ? 'Kalian berdua sudah di room. Waktunya main!' : `Bagikan kode ${code} atau link room ke pasanganmu.`;
  }
  $('#bingoV').hidden = room.game !== 'bingo';
  $('#tttV').hidden = room.game !== 'ttt';
  if (room.game === 'bingo') renderBingo();
  if (room.game === 'ttt') renderTTT();
  renderCards();
  renderWheel();
  if (room.game === 'bingo') checkLines();
}

document.querySelectorAll('#gameTabs .tab').forEach(b => b.addEventListener('click', () => {
  if (role !== 'host') return; act(r => { r.game = b.dataset.game; });
}));
$('#bmode').addEventListener('change', e => act(r => { r.settings.bmode = e.target.value; }));
$('#tmode').addEventListener('change', e => act(r => { r.settings.tmode = e.target.value; }));

/* ---------- bingo ---------- */
const LINES = [];
for (let i = 0; i < 5; i++) { LINES.push([0, 1, 2, 3, 4].map(j => i * 5 + j)); LINES.push([0, 1, 2, 3, 4].map(j => j * 5 + i)); }
LINES.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
const shuffle = () => { const a = Array.from({ length: 25 }, (_, i) => i + 1); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const boardKey = () => `ldr-board-${code}-${room.bingo.round}-${role}`;
function myBoard() { let b = local.get(boardKey(), null); if (!b || !Array.isArray(b.nums)) { b = { nums: shuffle(), fill: false }; local.set(boardKey(), b); } return b; }
const countLines = (nums, called) => LINES.filter(l => l.every(i => nums[i] != null && called.includes(nums[i]))).length;
const letters = n => 'BINGO'.split('').map((ch, i) => (i < n ? ch : `<i>${ch}</i>`)).join('');

function renderBingo() {
  const b = room.bingo, bd = myBoard(), called = b.called, L = countLines(bd.nums, called);
  const last = called[called.length - 1], myTurn = b.phase === 'play' && b.turn === role;
  const iReady = !!b.ready[role], pReady = !!b.ready[other(role)];
  $('#bgrid').classList.toggle('myturn', myTurn);
  $('#bgrid').innerHTML = bd.nums.map((n, i) => {
    const cls = ['cell']; const mk = n != null && called.includes(n);
    if (n == null) cls.push('empty'); if (mk) cls.push('mk'); if (n != null && n === last) cls.push('last');
    let dis = false;
    if (b.phase === 'setup') dis = iReady || !bd.fill || n != null;
    else dis = !myTurn || mk || b.phase !== 'play';
    return `<button class="${cls.join(' ')}" data-i="${i}" ${dis ? 'disabled' : ''} aria-label="${n == null ? 'Kotak kosong' : 'Angka ' + n}">${n == null ? '' : n}</button>`;
  }).join('');
  document.querySelectorAll('#letters span').forEach((s, i) => s.classList.toggle('on', i < L));

  const filled = bd.nums.filter(n => n != null).length;
  $('#bsetup').hidden = b.phase !== 'setup';
  $('#bover').hidden = b.phase !== 'over';
  $('#bshuffle').disabled = $('#bfill').disabled = iReady;
  $('#bfill').textContent = bd.fill ? 'Kosongkan & isi ulang' : 'Isi sendiri';
  $('#bready').textContent = iReady ? 'Batal siap' : 'Siap!';
  $('#bready').disabled = filled < 25;

  let st = '', sub = '';
  if (b.phase === 'setup') {
    st = bd.fill && filled < 25 ? `Ketuk kotak kosong untuk menaruh angka ${filled + 1}` : (iReady ? 'Kamu sudah siap' : 'Kartu siap? Tekan Siap!');
    sub = !room.players.guest ? 'Menunggu pasangan bergabung…' : `${partner()} ${pReady ? 'sudah siap' : 'belum siap'}`;
  } else if (b.phase === 'play') {
    st = myTurn ? 'Giliranmu: ketuk satu angka untuk disebut' : `Giliran ${partner()} menyebut angka`;
    sub = last ? `Angka terakhir: ${last} (disebut ${pname(other(b.turn))})` : `${pname('host')} menyebut angka pertama.`;
  } else {
    st = b.winner === role ? 'BINGO! Kamu menang' : `${pname(b.winner)} BINGO duluan!`;
    sub = 'Tekan Main lagi untuk kartu baru.';
    $('#boverTitle').textContent = b.winner === role ? 'Kamu menang!' : `${pname(b.winner)} menang`;
  }
  $('#bstatus').textContent = st; $('#bsub').textContent = sub;
  $('#bscore').innerHTML = ['host', 'guest'].filter(r => room.players[r]).map(r =>
    `<div><span>${esc(pname(r))}${r === role ? ' (kamu)' : ''}</span><b>${letters(Math.min(5, b.lines[r] || 0))}</b></div>`).join('');
  $('#bhist').innerHTML = called.length ? called.map(n => `<span>${n}</span>`).join('') : '<span class="muted" style="background:none">Belum ada.</span>';
}

$('#bgrid').addEventListener('click', e => {
  const btn = e.target.closest('.cell'); if (!btn || btn.disabled || !room) return;
  const i = +btn.dataset.i, b = room.bingo, bd = myBoard();
  if (b.phase === 'setup') {
    if (b.ready[role] || !bd.fill || bd.nums[i] != null) return;
    bd.nums[i] = bd.nums.filter(n => n != null).length + 1; local.set(boardKey(), bd); renderBingo(); return;
  }
  const n = bd.nums[i], round = b.round;
  act(r => {
    const B = r.bingo;
    if (B.round !== round || B.phase !== 'play' || B.turn !== role || B.called.includes(n)) return false;
    B.called.push(n); B.turn = other(role);
  });
});
$('#bshuffle').addEventListener('click', () => { local.set(boardKey(), { nums: shuffle(), fill: false }); renderBingo(); });
$('#bfill').addEventListener('click', () => { local.set(boardKey(), { nums: Array(25).fill(null), fill: true }); renderBingo(); });
$('#bready').addEventListener('click', () => {
  const round = room.bingo.round;
  if (myBoard().nums.some(n => n == null)) return;
  act(r => {
    const B = r.bingo;
    if (B.round !== round || B.phase !== 'setup') return false;
    B.ready[role] = !B.ready[role];
    if (B.ready.host && B.ready.guest && r.players.guest) { B.phase = 'play'; B.turn = 'host'; }
  });
});
$('#bagain').addEventListener('click', () => { const round = room.bingo.round; act(r => { if (r.bingo.round !== round) return false; r.bingo = newBingo(round + 1); }); });

let checking = false;
async function checkLines() {
  if (checking || !room || room.game !== 'bingo') return;
  const b = room.bingo; if (b.phase === 'setup') return;
  const L = countLines(myBoard().nums, b.called), sp = b.spun[role] || 0, md = room.settings.bmode;
  const trig = md === 'line' ? L > sp : (L >= 5 && sp < 5);
  if (!trig && (b.lines[role] || 0) === L && !(L >= 5 && !b.winner)) return;
  checking = true;
  const round = b.round;
  await act(r => {
    const B = r.bingo; if (B.round !== round) return false;
    let ch = false;
    if ((B.lines[role] || 0) !== L) { B.lines[role] = L; ch = true; }
    const sp2 = B.spun[role] || 0, m2 = r.settings.bmode;
    if (m2 === 'line' ? L > sp2 : (L >= 5 && sp2 < 5)) {
      B.spun[role] = m2 === 'line' ? L : 5;
      r.queue.push(entry(role, L >= 5 ? 'BINGO!' : 'Garis selesai!', L >= 5 ? 'B-I-N-G-O lengkap!' : `Garis ke-${L} (huruf ${'BINGO'[L - 1]}).`));
      ch = true;
    }
    if (L >= 5 && !B.winner) { B.winner = role; B.phase = 'over'; ch = true; }
    return ch ? undefined : false;
  });
  checking = false;
}

/* ---------- mega tictactoe ---------- */
const W3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const PLACE = ['kiri atas', 'tengah atas', 'kanan atas', 'kiri tengah', 'tengah', 'kanan tengah', 'kiri bawah', 'tengah bawah', 'kanan bawah'];
const win3 = (a, p) => W3.some(l => l.every(i => a[i] === p));
const mname = m => pname(m === 'X' ? 'host' : 'guest');

function renderTTT() {
  const t = room.ttt, me = markOf(role), myTurn = !t.winner && t.turn === me;
  const cells = t.cells.split(''), small = t.small.split('');
  const playable = b => !t.winner && small[b] === '.' && (t.active === -1 || t.active === b);
  $('#nx').textContent = pname('host'); $('#no').textContent = pname('guest');
  $('#mega').innerHTML = small.map((s, b) => {
    const p = playable(b);
    let h = `<div class="sb ${p ? 'act' : ''} ${!p && s === '.' && !t.winner ? 'off' : ''}">`;
    for (let c = 0; c < 9; c++) {
      const i = b * 9 + c, v = cells[i] === '.' ? '' : cells[i];
      h += `<button class="tc ${v.toLowerCase()} ${i === t.last ? 'lastmv' : ''}" data-i="${i}" ${!p || v || !myTurn ? 'disabled' : ''} aria-label="Papan ${PLACE[b]}, kotak ${PLACE[c]}${v ? ', ' + v : ''}">${v}</button>`;
    }
    if (s !== '.') h += `<div class="bigm ${s.toLowerCase()}">${s === 'D' ? 'Seri' : s}</div>`;
    return h + '</div>';
  }).join('');
  const full = small.every(s => s !== '.');
  $('#tstatus').textContent = t.winner ? `${mname(t.winner)} menang Mega TicTacToe!` : full ? 'Seri! Semua papan sudah selesai.'
    : `${myTurn ? 'Giliranmu' : 'Giliran ' + mname(t.turn)} (${t.turn}) · ${t.active === -1 ? 'bebas pilih papan' : 'di papan ' + PLACE[t.active]}`;
  $('#tlast').textContent = t.last >= 0 ? `Langkah terakhir ${mname(cells[t.last])}: papan ${PLACE[Math.floor(t.last / 9)]}, kotak ${PLACE[t.last % 9]}` : `${pname('host')} (X) jalan duluan.`;
  $('#tundo').disabled = !(t.lastBy === role && t.prev && !t.winner);
}
$('#mega').addEventListener('click', e => {
  const btn = e.target.closest('.tc'); if (!btn || btn.disabled) return;
  const i = +btn.dataset.i, b = Math.floor(i / 9), c = i % 9;
  act(r => {
    const t = r.ttt, me = markOf(role);
    const cells = t.cells.split(''), small = t.small.split('');
    if (t.winner || t.turn !== me || cells[i] !== '.' || small[b] !== '.' || (t.active !== -1 && t.active !== b)) return false;
    t.prev = JSON.stringify({ cells: t.cells, small: t.small, turn: t.turn, active: t.active, last: t.last });
    t.lastBy = role;
    cells[i] = me;
    const sub = cells.slice(b * 9, b * 9 + 9);
    let smallWin = false;
    if (win3(sub, me)) { small[b] = me; smallWin = true; } else if (sub.every(v => v !== '.')) small[b] = 'D';
    t.cells = cells.join(''); t.small = small.join(''); t.last = i;
    if (win3(small, me)) t.winner = me;
    t.active = small[c] !== '.' ? -1 : c;
    t.turn = me === 'X' ? 'O' : 'X';
    if (t.winner) r.queue.push(entry(role, 'Menang besar!', 'Tiga papan sejajar dikuasai.'));
    else if (smallWin && r.settings.tmode === 'small') r.queue.push(entry(role, 'Papan direbut!', `Papan ${PLACE[b]} jadi milik ${me}.`));
  });
});
$('#tundo').addEventListener('click', () => act(r => {
  const t = r.ttt; if (t.lastBy !== role || !t.prev || t.winner) return false;
  Object.assign(t, JSON.parse(t.prev), { prev: '', lastBy: '', winner: '' });
}));
armed($('#tnew'), () => act(r => { r.ttt = newTTT(); }));

/* ---------- kartu ---------- */
$('#ccat').innerHTML = CATS.map(c => `<option value="${c.k}">${c.type} · ${c.lvl}</option>`).join('');
const baseCount = Object.values(BASE).reduce((a, v) => a + v.length, 0);
const fillName = (txt, who) => String(txt).replaceAll('[nama pasangan]', who).replaceAll('[nama]', who);
function renderCards() {
  $('#cardCount').textContent = baseCount + room.custom.length;
  const l = $('#clist');
  if (!room.custom.length) { l.innerHTML = '<li class="muted" style="background:none;padding:0">Belum ada kartu buatan kalian.</li>'; return; }
  l.innerHTML = room.custom.map((c, i) => {
    const cat = CATS.find(x => x.k === c.k) || CATS[0];
    return `<li><span><small>${cat.type} · ${cat.lvl} · dari ${esc(pname(c.by))}</small>${esc(c.text)}</span><button data-del="${i}" aria-label="Hapus kartu">×</button></li>`;
  }).join('');
}
$('#cform').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('#ctext').value.trim(), k = $('#ccat').value; if (!text) return;
  const ok = await act(r => { r.custom.push({ k, text, by: role }); r.used[k] = []; });
  if (ok) { $('#ctext').value = ''; toast('Kartu ditambahkan'); }
});
$('#clist').addEventListener('click', e => {
  const btn = e.target.closest('[data-del]'); if (!btn) return;
  const i = +btn.dataset.del, text = room.custom[i] && room.custom[i].text;
  act(r => { if (!r.custom[i] || r.custom[i].text !== text) return false; r.used[r.custom[i].k] = []; r.custom.splice(i, 1); });
});
function pickText(r, k) {
  const pool = [...BASE[k], ...r.custom.filter(c => c.k === k).map(c => c.text)];
  let used = (r.used[k] || []).filter(i => i < pool.length);
  if (used.length >= pool.length) used = [];
  const free = pool.map((_, i) => i).filter(i => !used.includes(i));
  const i = free[Math.floor(Math.random() * free.length)];
  used.push(i); r.used[k] = used;
  return pool[i];
}

/* ---------- wheel (tersinkron) ---------- */
const T = Math.PI * 2, SEG = T / CATS.length, cv = $('#wheel'), ctx = cv.getContext('2d');
let rot = 0, anim = 0, animId = '';
const entry = (from, title, why) => ({ id: rid(), from, title, why, state: 'ready', k: '', theta: 0, text: '', spunAt: 0 });
function drawWheel() {
  const S = cv.clientWidth || 300, dpr = window.devicePixelRatio || 1;
  cv.width = S * dpr; cv.height = S * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = S / 2; ctx.clearRect(0, 0, S, S); ctx.save(); ctx.translate(r, r); ctx.rotate(rot);
  CATS.forEach((c, i) => {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r - 4, i * SEG - Math.PI / 2, (i + 1) * SEG - Math.PI / 2); ctx.closePath();
    ctx.fillStyle = c.col; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.save(); ctx.rotate(i * SEG + SEG / 2 - Math.PI / 2); ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
    ctx.font = `800 ${Math.round(S * 0.075)}px "Baloo 2",sans-serif`; ctx.fillText(c.type.toUpperCase(), r - 16, 0);
    ctx.font = `700 ${Math.round(S * 0.047)}px Nunito,sans-serif`; ctx.fillText(c.lvl, r - 16, S * 0.055); ctx.restore();
  });
  ctx.beginPath(); ctx.arc(0, 0, r * 0.14, 0, T); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#e0244d'; ctx.stroke(); ctx.restore();
}
function renderWheel() {
  const q = room && room.queue[0], ov = $('#ov');
  if (!q) { ov.hidden = true; animId = ''; return; }
  const wasHidden = ov.hidden; ov.hidden = false;
  const victim = pname(other(q.from));
  $('#whead').textContent = q.title;
  $('#wwhy').textContent = `${q.why} ${pname(q.from)} memutar wheel untuk ${victim}.`;
  if (q.state !== 'spun') {
    $('#wres').hidden = true;
    $('#wspin').hidden = q.from !== role; $('#wspin').disabled = false;
    $('#wwait').hidden = q.from === role; $('#wwait').textContent = `Menunggu ${pname(q.from)} memutar wheel…`;
    requestAnimationFrame(drawWheel);
    if (wasHidden && q.from === role) $('#wspin').focus();
    return;
  }
  $('#wspin').hidden = true; $('#wwait').hidden = true;
  if (animId !== q.id) {
    animId = q.id;
    const late = Date.now() - (q.spunAt || 0) > 8000;
    spinTo(q.theta, late ? 0 : (reduce ? 600 : 4200));
  } else if (!anim) showResult();
}
function showResult() {
  const q = room && room.queue[0]; if (!q || q.state !== 'spun') return;
  const c = CATS.find(x => x.k === q.k) || CATS[0], victim = pname(other(q.from));
  const tag = $('#wtag'); tag.textContent = `${c.type} · ${c.lvl} · untuk ${victim}`; tag.style.background = c.col;
  $('#wtext').textContent = fillName(q.text, victim);
  $('#wnote').hidden = !(/(kirim|rekam|direkam)/i.test(q.text) && /foto|video|selfie|rekam/i.test(q.text));
  $('#wfresh').hidden = /galeri/i.test(q.text);
  $('#wres').hidden = false;
}
function spinTo(theta, dur) {
  if (anim) cancelAnimationFrame(anim);
  const base = rot + T * 6, end = base + ((((-theta - base) % T) + T) % T);
  $('#wres').hidden = true;
  if (!dur) { rot = end % T; anim = 0; requestAnimationFrame(() => { drawWheel(); showResult(); }); return; }
  const start = rot, t0 = performance.now();
  const step = now => {
    const t = Math.min(1, (now - t0) / dur);
    rot = start + (end - start) * (1 - Math.pow(1 - t, 3)); drawWheel();
    if (t < 1) anim = requestAnimationFrame(step); else { anim = 0; rot = end % T; showResult(); $('#wdone').focus(); }
  };
  anim = requestAnimationFrame(step);
}
$('#wspin').addEventListener('click', () => {
  const id = room.queue[0] && room.queue[0].id; $('#wspin').disabled = true;
  act(r => {
    const q = r.queue[0]; if (!q || q.id !== id || q.from !== role || q.state === 'spun') return false;
    const idx = Math.floor(Math.random() * CATS.length);
    q.k = CATS[idx].k; q.theta = idx * SEG + SEG * (0.2 + Math.random() * 0.6);
    q.text = pickText(r, q.k); q.state = 'spun'; q.spunAt = Date.now();
  }).then(ok => { if (!ok) $('#wspin').disabled = false; });
});
$('#wreroll').addEventListener('click', () => {
  const id = room.queue[0] && room.queue[0].id;
  act(r => { const q = r.queue[0]; if (!q || q.id !== id || q.state !== 'spun') return false; q.text = pickText(r, q.k); });
});
$('#wdone').addEventListener('click', () => {
  const id = room.queue[0] && room.queue[0].id;
  act(r => { if (!r.queue[0] || r.queue[0].id !== id) return false; r.queue.shift(); });
});
$('#freeBtn').addEventListener('click', () => act(r => { r.queue.push(entry(role, 'Putaran bebas', 'Tanpa syarat, langsung main.')); }));
window.addEventListener('resize', () => { if (!$('#ov').hidden && !anim) drawWheel(); });

/* ---------- boot ---------- */
const qcode = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 5);
if (qcode) {
  codeIn.value = qcode;
  const sess = session.get('ldr-sess', null);
  if (sess && sess.code === qcode && sess.name) { nameIn.value = sess.name; setBusy(true); enter(qcode, sess.name).finally(() => setBusy(false)); }
  else (nameIn.value ? $('#joinBtn') : nameIn).focus();
}
