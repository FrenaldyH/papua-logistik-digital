# PapuaLogistik Digital

Aplikasi pencatatan distribusi kebutuhan pokok untuk PapuaLogistik (organisasi fiktif) di tiga kecamatan pilot
pegunungan Papua. Aplikasi ini mewujudkan rencana proyek *Project Planning Varian C*:

- **Aplikasi lapangan** (PWA) untuk kader, agen, dan toko kampung. Tetap mencatat **tanpa sinyal**.
- **Node kecamatan** yang melayani HP di wilayahnya walau terputus dari pusat.
- **Dashboard** yang mengukur indikator MOV (M1–M5) dari catatan lapangan.

| Beranda saat offline | Pilih barang | Rincian tarif | Label pengiriman |
|---|---|---|---|
| ![Beranda offline](docs/gambar/beranda-offline.png) | ![Pilih barang](docs/gambar/transaksi-barang.png) | ![Rincian tarif](docs/gambar/transaksi-rincian.png) | ![Label QR](docs/gambar/label-pengiriman.png) |

![Dashboard ringkasan MOV](docs/gambar/dashboard-ringkasan.png)

## Mencoba demo

Butuh Node.js 24 atau lebih baru.

```bash
npm install
npm run demo
```

Perintah ini mem-build aplikasi, mengisi data fiktif bila database masih kosong, lalu menyalakan empat server.
Tekan Ctrl+C untuk menghentikan semuanya.

| Alamat | Untuk akun | PIN |
|---|---|---|
| http://localhost:4000 (pusat) | `manajemen`, `keuangan`, `logistik`, `admin` | `123456` |
| http://localhost:4001 (Kecamatan A) | `kader.a`, `agen.a`, `toko.a` | `123456` |
| http://localhost:4002 (Kecamatan B) | `kader.b`, `agen.b`, `toko.b` | `123456` |
| http://localhost:4003 (Kecamatan C) | `kader.c`, `agen.c`, `toko.c` | `123456` |

Data demo berisi 120 warga per kecamatan (organisasi sesungguhnya 2.400 warga) dan sekitar 60 hari riwayat.
Tanggalnya dihitung mundur dari saat data diisi. **Jalankan `npm run seed:reset` pada hari presentasi**, sebelum
`npm run demo`, supaya indikator 30 hari terakhir tidak kosong. Perintah itu menghapus semua catatan di `server/data/`.

### Alur yang bisa dicoba

1. Masuk sebagai `kader.a` di :4001. Di DevTools, buka tab Network dan pilih **Offline**.
2. Daftarkan warga, catat transaksi, lalu muat ulang halaman. Data tetap ada dan badge menunjukkan jumlah yang belum terkirim.
3. Matikan mode Offline. Badge berubah menjadi "semua terkirim".
4. Masuk sebagai `agen.a`, buat pengiriman, dan salin kode labelnya (`KRM-A-…`).
5. Masuk sebagai `toko.a`, pilih Terima Barang, lalu pindai label atau ketik kodenya.
6. Masuk sebagai `keuangan` di :4000 dan tandai komisi pengiriman itu dibayar. Data dari node sampai di pusat dalam 15 detik.

Pakai jendela penyamaran atau profil browser terpisah untuk setiap akun pada alamat yang sama.

## Fitur dan layarnya

Kode fitur mengikuti Tabel 6.1 pada laporan. Cakupannya prioritas *Must* dan *Should*.

| Fitur | Layar | Peran |
|---|---|---|
| F1 Registrasi warga | Daftar Warga, dengan kartu anggota ber-QR | kader, agen |
| F2 Transaksi, termasuk offline | Transaksi Baru (3 langkah) | kader, agen |
| F3 Rincian tarif | Langkah "Periksa transaksi"; kelola di Dashboard → Tarif | kader, agen; staf koperasi |
| F4 Status bayar per alur | Pembayaran; Dashboard → Pembayaran | kader, agen; staf koperasi |
| F5 Ketepatan dan mutu kiriman | Pengiriman, Terima Barang; Dashboard → Pengiriman | agen, toko; logistik |
| F6 Ketertelusuran QR | Kartu anggota, struk transaksi, label pengiriman | kader, agen, toko |
| F7 Dashboard M1–M5 | Dashboard → Ringkasan | staf koperasi |
| N6 Jejak audit dan pembatalan | Riwayat; Dashboard → Riwayat | semua (manajemen hanya melihat) |
| F9 Sinkronisasi | Badge di setiap beranda, layar Sinkron; Dashboard → Node | semua |

Dashboard juga punya halaman Input data (hitung fisik untuk M1, biaya bulanan untuk M5) dan Pengguna (khusus admin).

### Membatalkan catatan yang salah

Catatan tidak bisa diedit. Yang salah dibatalkan lewat Riwayat dengan memilih alasannya, lalu dicatat ulang.
Catatan yang dibatalkan tetap terlihat, tetapi tidak dihitung di indikator mana pun.

| Siapa | Boleh membatalkan |
|---|---|
| Kader, agen, toko | Catatannya sendiri, paling lama 24 jam setelah dicatat |
| Keuangan | Transaksi, pembayaran, biaya operasional |
| Logistik | Pengiriman, penerimaan, hitung fisik |
| Admin | Semua jenis di atas |

Transaksi yang sudah dibayar dan pengiriman yang sudah diterima baru bisa dibatalkan setelah pembayaran atau
penerimaannya dibatalkan. Aturan ini diperiksa di layar dan sekali lagi di server.

## Cara kerja

```
HP kader/agen/toko (PWA, IndexedDB)  ──saat ada sinyal──►  Node kecamatan A/B/C  ──berkala──►  Server pusat
          offline-first (ADR-2)                                  (ADR-1)                          (ADR-4)
```

- **Catatan tidak pernah diubah.** Setiap transaksi, pengiriman, dan pelunasan adalah *event* dengan id unik.
  Karena itu data dari banyak HP cukup digabung berdasarkan id, tanpa konflik, dan jejak auditnya utuh.
- **Satu rumus untuk semua.** Tarif dan KPI ada di `shared/rumus.ts`, dipakai tes, data demo, dan aplikasi.
- **Node boleh rusak.** Setiap database punya identitas. Saat node diganti, HP mengirim ulang catatannya sendiri.
- **Data warga dibatasi (UU PDP).** Toko tidak menerima data warga. Keuangan, logistik, dan manajemen hanya menerima
  nomor anggota; nama dan nomor HP disaring di server, bukan sekadar disembunyikan di layar.

| Folder | Isi |
|---|---|
| `client/` | PWA React: `lapangan/` (aplikasi HP), `dashboard/` (staf koperasi), `lib/` (penyimpanan dan sinkronisasi) |
| `server/` | Node.js tanpa framework: `node:http`, `node:sqlite`, `node:crypto` |
| `shared/` | Tipe data, rumus tarif dan KPI |
| `test/` | Uji rumus, sinkronisasi, hak akses, dan pemulihan node |

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run demo` | Build, lalu pusat + node A, B, C |
| `npm run dev` | Pengembangan: pusat + node A + Vite di http://localhost:5173 |
| `npm test` / `npm run typecheck` | Uji otomatis / cek tipe |
| `npm run build` | Build PWA ke `dist/` |
| `npm run seed` / `npm run seed:reset` | Isi data demo / hapus semua data lalu isi ulang |
| `npm run seed:dasar` | Isi awal untuk pemakaian sungguhan, tanpa data fiktif |
| `npm run pusat`, `npm run node:a` (`b`, `c`) | Satu server saja, port 4000 dan 4001–4003 |

## Memakai di HP dan di lapangan

**HP harus membuka aplikasi lewat HTTPS.** Browser mematikan mode offline dan kamera di alamat `http://` biasa,
jadi aplikasi menolak berjalan di sana. Pengecualiannya hanya `localhost`.

- **Uji cepat dengan satu HP Android:** sambungkan lewat USB, aktifkan USB debugging, jalankan
  `adb reverse tcp:4001 tcp:4001`, lalu buka http://localhost:4001 di Chrome HP.
- **Pemakaian sungguhan:** pasang reverse proxy HTTPS (misalnya Caddy atau Nginx) di depan setiap server, dengan
  sertifikat yang dipercaya HP.

Sebelum dipakai sungguhan:

1. Sesuaikan `KATALOG` dan daftar toko di `server/seed.ts`, kosongkan `server/data/`, lalu jalankan `npm run seed:dasar`.
   Isinya hanya katalog, tarif, toko, dan akun `admin` dengan PIN acak yang ditampilkan sekali. Akun lain dibuat
   admin lewat Dashboard → Pengguna.
2. Set `KUNCI_NODE` dengan nilai acak yang sama di pusat dan semua node, misalnya hasil `openssl rand -hex 32`.
   Tanpa itu server memakai kunci pengembangan yang tertulis di repo ini.
3. Arahkan node ke pusat: `node server/main.ts --peran node --kecamatan A --hulu https://alamat-pusat`.
4. Cadangkan `server/data/` secara berkala. Seluruh catatan tersimpan di sana.

## Batasan

- Belum ada layar untuk menambah jenis barang atau toko; keduanya diisi lewat `server/seed.ts`.
- Baseline M5 sebesar Rp15.000 per transaksi adalah asumsi sampai studi baseline selesai.
- Pemindaian QR memakai kamera hanya di browser yang mendukung `BarcodeDetector`, seperti Chrome Android.
  Di browser lain, kode diketik manual.
- Portal toko (F8), F10, F11, notifikasi SMS, dan foto bukti pengiriman berada di luar cakupan rilis ini.

## Referensi desain

- [GSMA AgriTech](https://www.gsma.com/) dan panduan Dimagi untuk pengguna dengan literasi rendah: ikon besar berlabel, minim mengetik, status koneksi selalu terlihat.
- [Fastship Shipment Management Dashboard](https://dribbble.com/shots/25267761-Fastship-Shipment-Management-Dashboard): sidebar, kartu KPI, tabel pengiriman berstatus.
- [GOV.UK Design System](https://design-system.service.gov.uk/): satu pertanyaan per halaman, ringkasan kesalahan, tag status.
