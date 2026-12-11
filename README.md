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
| `npm test` | Jalankan uji rumus |
| `npm run typecheck` | Cek tipe TypeScript |
| `npm run build` | Build PWA ke `dist/` |

Butuh Node.js 24 atau lebih baru.
