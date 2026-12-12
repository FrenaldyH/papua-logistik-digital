// Trust boundary: every uploaded event is checked for shape and for the uploader's permission
// before it is stored, so a malformed or forged event can never reach the KPI formulas.
import type { Jenis, Peristiwa, PenggunaNode, Kecamatan } from "../shared/types.ts";
import { KECAMATAN } from "../shared/types.ts";
import { ALASAN_KOREKSI, BOLEH_MEMBUAT } from "../shared/rumus.ts";

type Cek = (v: unknown) => boolean;

const teks: Cek = (v) => typeof v === "string" && v.length > 0 && v.length <= 200;
const teksOpsional: Cek = (v) => v === undefined || (typeof v === "string" && v.length <= 500);
const angka: Cek = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e12;
const positif: Cek = (v) => angka(v) && (v as number) > 0;
const bool: Cek = (v) => typeof v === "boolean";
const waktu: Cek = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));
const kec: Cek = (v) => KECAMATAN.includes(v as Kecamatan);
const salahSatu = (...xs: string[]): Cek => (v) => xs.includes(v as string);
const pola = (re: RegExp): Cek => (v) => typeof v === "string" && re.test(v);
const daftar = (isi: Cek, maks: number, min = 0): Cek => (v) =>
  Array.isArray(v) && v.length >= min && v.length <= maks && v.every(isi);
const objek = (bentuk: Record<string, Cek>): Cek => (v) =>
  typeof v === "object" && v !== null && !Array.isArray(v)
  && Object.entries(bentuk).every(([k, c]) => c((v as Record<string, unknown>)[k]));

const rincian = objek({ hargaDasar: angka, ongkosAngkut: angka, komisiAgen: angka, marginKoperasi: angka, perSatuan: angka });

/** Required payload shape per event kind. */
const BENTUK: Record<Jenis, Cek> = {
  warga: objek({ id: teks, nomor: teks, nama: teks, kampung: teks, kecamatan: kec, hp: teksOpsional, diubahPada: waktu }),
  barang: objek({ id: teks, nama: teks, satuan: teks, ikon: teks, diubahPada: waktu }),
  tarif: objek({ barangId: teks, hargaDasar: angka, ongkosAngkut: angka, komisiAgen: angka, marginKoperasi: angka, diubahPada: waktu }),
  toko: objek({ id: teks, nama: teks, kampung: teks, kecamatan: kec, diubahPada: waktu }),
  transaksi: objek({
    wargaId: teks, total: angka, mandiri: bool,
    baris: daftar(objek({ barangId: teks, jumlah: positif, tarif: rincian, subtotal: angka }), 50, 1),
  }),
  pelunasan: objek({ refId: teks, alur: salahSatu("keluar", "masuk"), jumlah: angka }),
  pengiriman: objek({
    kode: teks, tokoId: teks, jadwalTiba: pola(/^\d{4}-\d{2}-\d{2}$/), komisi: angka,
    barang: daftar(objek({ barangId: teks, jumlah: positif }), 50, 1),
  }),
  penerimaan: objek({ pengirimanId: teks, mutu: salahSatu("baik", "rusak", "kurang"), catatan: teksOpsional }),
  hitungFisik: objek({ barangId: teks, lokasi: teks, catatanSistem: angka, fisik: angka }),
  biayaOperasional: objek({ bulan: pola(/^\d{4}-\d{2}$/), jumlah: angka }),
  koreksi: objek({ refId: teks, alasan: salahSatu(...ALASAN_KOREKSI) }),
};

const MAKS_JAM_KE_DEPAN = 24; // tolerate device clock drift, reject obviously future timestamps

/** Shape check of the envelope and payload. Returns a reason, or null when valid. */
export function periksaBentuk(e: unknown, sekarang = new Date()): string | null {
  if (typeof e !== "object" || e === null) return "bukan objek";
  const x = e as Record<string, unknown>;
  if (!teks(x.id) || (x.id as string).length > 64) return "id tidak valid";
  if (!Object.hasOwn(BENTUK, x.jenis as string)) return "jenis tidak dikenal";
  if (!(x.kecamatan === null || kec(x.kecamatan))) return "kecamatan tidak valid";
  if (!teks(x.petugasId) || !teks(x.perangkatId)) return "petugas/perangkat kosong";
  if (!waktu(x.dibuatPada)) return "waktu tidak valid";
  if (Date.parse(x.dibuatPada as string) > sekarang.getTime() + MAKS_JAM_KE_DEPAN * 3_600_000) return "waktu di masa depan";
  if (!BENTUK[x.jenis as Jenis](x.data)) return `isi ${x.jenis as string} tidak lengkap`;
  return null;
}

/**
 * Permission check for an event uploaded by a logged-in user.
 * `kecamatanServer` is set on a district node: it only accepts its own district's records.
 */
export function periksaIzin(e: Peristiwa, p: PenggunaNode, kecamatanServer: Kecamatan | null): string | null {
  if (!BOLEH_MEMBUAT[e.jenis].includes(p.peran)) return `peran ${p.peran} tidak boleh membuat ${e.jenis}`;
  if (e.petugasId !== p.id) return "petugas tidak sama dengan pengguna";
  // An agent must not mark their own commission as paid (would fake M2a): flow keluar is finance-only.
  if (e.jenis === "pelunasan" && e.data.alur === "keluar" && p.peran !== "keuangan") {
    return "pembayaran koperasi ke agen/toko hanya dicatat bagian keuangan";
  }
  if (p.kecamatan && e.kecamatan !== p.kecamatan) return "di luar kecamatan pengguna";
  if (kecamatanServer && e.kecamatan !== kecamatanServer) return "di luar kecamatan node ini";
  if ((e.jenis === "warga" || e.jenis === "toko") && e.data.kecamatan !== e.kecamatan) return "kecamatan data tidak cocok";
  if ((e.jenis === "barang" || e.jenis === "tarif") && e.kecamatan !== null) return "katalog berlaku untuk seluruh organisasi";
  return null;
}
