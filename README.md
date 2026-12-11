# PapuaLogistik Digital

Aplikasi pencatatan distribusi kebutuhan pokok untuk PapuaLogistik (organisasi fiktif) di tiga kecamatan pilot
pegunungan Papua. Aplikasi ini mewujudkan rencana proyek *Project Planning Varian C*: aplikasi lapangan untuk
kader dan agen yang **tetap berjalan tanpa sinyal**, node lokal per kecamatan, server pusat, dan dashboard
manajemen yang mengukur MOV (M1–M5).

> Status: dalam pengembangan. Bagian "Menjalankan" dan "Akun demo" dilengkapi saat rilis.

## Arsitektur

```
HP kader/agen (PWA, IndexedDB)  ──sinkron saat ada sinyal──►  Node kecamatan A/B/C  ──terjadwal──►  Server pusat
        offline-first (ADR-2)                                   (ADR-1)                              (ADR-4)
```

- Semua catatan adalah *event* yang tidak pernah diubah; koreksi dibuat sebagai event baru (audit trail).
- Rumus tarif dan KPI ada di `shared/` dan dipakai sama persis oleh HP dan server.

## Struktur

| Folder | Isi |
|---|---|
| `client/` | PWA React (aplikasi lapangan dan dashboard) |
| `server/` | Node.js 24, hanya modul bawaan (`node:http`, `node:sqlite`, `node:crypto`) |
| `shared/` | Tipe data, rumus tarif (F3) dan KPI MOV (M1–M5) |
| `test/` | Uji `node:test` |

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm install` | Pasang dependensi |
| `npm run dev` | Mode pengembangan: pusat (:4000) + node Kecamatan A (:4001) + Vite (:5173), buka http://localhost:5173 |
| `npm test` | Jalankan uji rumus |
| `npm run typecheck` | Cek tipe TypeScript |
| `npm run build` | Build PWA ke `dist/` |
| `npm run seed` | Isi data demo fiktif ke database pusat (`npm run seed:reset` untuk mengulang dari nol) |
| `npm run pusat` | Server pusat di port 4000 |
| `npm run node:a` / `node:b` / `node:c` | Node kecamatan di port 4001 / 4002 / 4003, sinkron ke pusat tiap 60 detik |

Butuh Node.js 24 atau lebih baru. Database SQLite tersimpan di `server/data/` (tidak ikut di-commit).

### Kunci node

Node dan pusat saling mengenali lewat kunci bersama di variabel lingkungan `KUNCI_NODE`. Tanpa variabel ini
dipakai kunci pengembangan (muncul peringatan). Untuk pemakaian sungguhan, set nilai acak yang sama di pusat
dan semua node, misalnya `KUNCI_NODE=$(openssl rand -hex 32)`.

### Akun demo

Semua akun demo memakai PIN `123456`. Ganti sebelum dipakai sungguhan.

| Akun | Peran |
|---|---|
| `kader.a`, `kader.b`, `kader.c` | Kader warga per kecamatan |
| `agen.a`, `agen.b`, `agen.c` | Agen distribusi per kecamatan |
| `toko.a`, `toko.b`, `toko.c` | Toko kampung per kecamatan |
| `keuangan`, `logistik`, `manajemen`, `admin` | Staf koperasi (seluruh kecamatan) |

Data demo berisi 120 warga per kecamatan (organisasi sesungguhnya 2.400 warga) dan 60 hari riwayat transaksi,
pengiriman, pembayaran, hitung fisik, dan biaya operasional. Angkanya dibuat mendekati hasil evaluasi di laporan
(penggunaan sekitar 66%, biaya per transaksi sekitar 108% baseline).
