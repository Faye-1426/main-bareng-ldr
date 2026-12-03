# Main Bareng LDR 💌

Game untuk pasangan LDR: **Bingo** dan **Mega TicTacToe** yang tersambung lewat room, plus wheel **Truth or Dare** (Spicy, Hot, Extreme).

- Host membuat room dan memilih game. Pasangan join lewat **kode 5 huruf** atau **link**.
- Setiap langkah, setiap putaran wheel, dan setiap kartu tersinkron realtime di kedua HP.
- Kartu Bingo masing-masing tetap rahasia (hanya disimpan di HP sendiri).
- Kartu Truth or Dare tambahan buatan kalian tersimpan di room.

Situs ini statis (HTML/CSS/JS, tanpa build), jadi bisa langsung di-host di **GitHub Pages**. Sinkronisasinya memakai **Firebase Realtime Database** versi gratis (paket Spark).

---

## 1. Siapkan Firebase (±5 menit)

1. Buka <https://console.firebase.google.com>, lalu klik **Add project** / **Create a project**. Google Analytics boleh dimatikan.
2. Di menu kiri, buka **Build → Realtime Database → Create Database**.
   - Lokasi: pilih **Singapore (asia-southeast1)** supaya cepat dari Indonesia.
   - Mode: pilih **Start in locked mode** (aturannya kita isi di langkah 4).
3. Daftarkan web app: **Project settings** (ikon gear) → **Your apps** → ikon **`</>`** (Web) → isi nama, misal `ldr-game` → **Register app**. Tidak perlu Firebase Hosting.
4. Di tab **Rules** pada Realtime Database, hapus isinya, tempel isi file [`database.rules.json`](database.rules.json), lalu klik **Publish**.
5. Salin objek `firebaseConfig` yang ditampilkan Firebase ke file [`firebase-config.js`](firebase-config.js).
   **Pastikan `databaseURL` terisi**, contohnya `https://nama-project-default-rtdb.asia-southeast1.firebasedatabase.app`. Kalau tidak ada di config, salin URL-nya dari halaman Realtime Database.

> `apiKey` Firebase memang aman ditaruh di kode publik. Yang menjaga data adalah **Rules** di langkah 4.

## 2. Upload ke GitHub & aktifkan Pages

1. Buat repository baru di GitHub, misalnya `main-bareng-ldr`.
2. Upload semua file di folder ini, dengan struktur seperti di bawah. Bisa lewat **Add file → Upload files**, atau `git push`.
3. Buka **Settings → Pages → Build and deployment**, lalu pilih **Source: Deploy from a branch**, **Branch: `main`**, folder **`/ (root)`**, dan klik **Save**.
4. Tunggu 1–2 menit. Situsmu akan tersedia di `https://USERNAME.github.io/main-bareng-ldr/`.

```
index.html
style.css
firebase-config.js      ← isi dengan config Firebase-mu
database.rules.json     ← ditempel ke Firebase Rules (tidak dipakai situs)
js/
  app.js                ← logika game, room, wheel
  net.js                ← koneksi Firebase / mode uji lokal
  cards.js              ← daftar kartu Truth or Dare (bebas diubah)
```

## 3. Cara main

1. Kamu buka situsnya, isi nama, lalu klik **Buat room**.
2. Klik **Bagikan link**, atau kirim **kode room** ke pasanganmu.
3. Pasangan membuka link (atau memasukkan kode), mengisi nama, lalu klik **Gabung**.
4. Host memilih **Bingo LDR** atau **Mega TicTacToe**. Game bisa diganti kapan saja.
5. Video call-an sambil main 😄

**Bingo**: masing-masing menyiapkan kartu 1–25 (acak atau isi sendiri), lalu tekan **Siap**. Kalian bergantian mengetuk angka di kartu sendiri untuk "menyebutnya", dan angka itu otomatis tercoret di kartu kalian berdua. Setiap garis lurus menyalakan satu huruf B-I-N-G-O. Yang dapat garis memutar wheel untuk pasangannya.

**Mega TicTacToe**: host = X, pasangan = O. Kotak kecil yang kamu isi menentukan papan tempat lawan main berikutnya. Menang papan kecil (opsional) atau menang besar berarti memutar wheel.

**Wheel**: hanya pemenang yang bisa menekan **Putar**, dan keduanya melihat wheel berputar bersamaan. **Ganti kartu** mengganti pertanyaan, **Selesai** menutup wheel untuk berdua.

## Mencoba tanpa Firebase (mode uji lokal)

Selama `databaseURL` di `firebase-config.js` masih kosong, game berjalan dalam **mode uji lokal**: room hanya tersambung antar-tab di **browser yang sama**. Cara mencobanya:

```bash
# di folder ini (modul JS tidak jalan kalau index.html dibuka langsung sebagai file)
python3 -m http.server 8000
# buka http://localhost:8000 di dua tab: tab 1 buat room, tab 2 gabung
```

## Mengubah kartu

Edit `js/cards.js`. Ada 6 kategori: `truth-spicy`, `dare-spicy`, `truth-hot`, `dare-hot`, `truth-extreme`, `dare-extreme`. Tulisan `[nama pasangan]` otomatis diganti nama orang yang kena wheel.

## Catatan

- Siapa pun yang tahu kode room bisa membuka room itu, jadi kode hanya dibagikan ke pasanganmu.
- Room lama tidak terhapus otomatis. Kalau mau dibersihkan, hapus node `rooms` di Firebase Console → Realtime Database → Data. Paket gratis Firebase sangat cukup untuk pemakaian berdua.
- Kalau pasangan tidak sengaja menutup tab, cukup buka link room lagi dan isi nama. Selama slot pasangan sedang offline, dia bisa masuk lagi.
