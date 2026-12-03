// Lapisan koneksi: Firebase Realtime Database, atau mode uji lokal (antar-tab) kalau config kosong.
import { firebaseConfig } from '../firebase-config.js';

const FB_VER = '10.12.2';
export const mode = firebaseConfig && firebaseConfig.databaseURL ? 'firebase' : 'local';

let fb = null;
async function loadFirebase() {
  if (fb) return fb;
  const appMod = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app.js`);
  const dbMod = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-database.js`);
  const app = appMod.initializeApp(firebaseConfig);
  fb = { ...dbMod, db: dbMod.getDatabase(app) };
  return fb;
}

// Meniru cara Firebase menyimpan data: array/objek kosong, null dan undefined hilang.
function clean(v) {
  if (Array.isArray(v)) { const a = v.map(clean).filter(x => x !== undefined); return a.length ? a : undefined; }
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) { const c = clean(x); if (c !== undefined) o[k] = c; }
    return Object.keys(o).length ? o : undefined;
  }
  return v === null ? undefined : v;
}

/** Buat room baru. Hasil: true kalau berhasil, false kalau kode sudah dipakai. */
export async function createRoom(code, data) {
  if (mode === 'firebase') {
    const f = await loadFirebase();
    const res = await f.runTransaction(f.ref(f.db, 'rooms/' + code), cur => (cur === null ? data : undefined));
    return res.committed;
  }
  const key = 'ldr-room-' + code;
  if (localStorage.getItem(key)) return false;
  localStorage.setItem(key, JSON.stringify(clean(data)));
  return true;
}

/** Buka koneksi ke room. */
export async function openRoom(code) {
  if (mode === 'firebase') {
    const f = await loadFirebase();
    const roomRef = f.ref(f.db, 'rooms/' + code);
    let offPresence = null, onlineRef = null;
    return {
      subscribe(cb) { return f.onValue(roomRef, s => cb(s.val())); },
      async tx(fn) { const res = await f.runTransaction(roomRef, fn); return res.committed; },
      presence(role) {
        onlineRef = f.ref(f.db, `rooms/${code}/players/${role}/online`);
        offPresence = f.onValue(f.ref(f.db, '.info/connected'), s => {
          if (s.val() === true) f.onDisconnect(onlineRef).set(false).then(() => f.set(onlineRef, true));
        });
      },
      async leave() {
        if (offPresence) offPresence();
        if (onlineRef) { await f.onDisconnect(onlineRef).cancel(); await f.set(onlineRef, false); }
        f.off(roomRef);
      }
    };
  }
  // Mode uji lokal: localStorage + BroadcastChannel (antar-tab di browser yang sama).
  const key = 'ldr-room-' + code;
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(key) : null;
  const read = () => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } };
  const subs = new Set();
  const fire = () => { const v = read(); subs.forEach(cb => cb(v)); };
  if (bc) bc.onmessage = fire;
  const onStorage = e => { if (e.key === key) fire(); };
  window.addEventListener('storage', onStorage);
  return {
    subscribe(cb) { subs.add(cb); setTimeout(() => cb(read()), 0); return () => subs.delete(cb); },
    async tx(fn) {
      const out = fn(read());
      if (out === undefined || out === null) return false;
      localStorage.setItem(key, JSON.stringify(clean(out) || null));
      if (bc) bc.postMessage(1);
      fire();
      return true;
    },
    presence() {},
    async leave() { subs.clear(); window.removeEventListener('storage', onStorage); if (bc) bc.close(); }
  };
}
