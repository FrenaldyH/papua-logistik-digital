// Fictional demo data for the three pilot districts, written into the central database.
// Seeded PRNG, but dates are relative to now, so dashboard numbers shift a little between runs. Rates are tuned to resemble the
// report's six-month evaluation: M2 reached, M1/M3/M4 improved, M5 slightly above baseline (~108%).
// Usage: node server/seed.ts [--reset] [--dasar]
//   --reset  wipes server/data/*.sqlite first, including district nodes
//   --dasar  real use: only an admin account (random PIN, printed once), catalogue, tariffs and shops
import { randomInt } from "node:crypto";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { bukaDb, simpanPengguna } from "./db.ts";
import { hashPin } from "./auth.ts";
import { simpan } from "./sync.ts";
import { BASELINE_BIAYA_PER_TRANSAKSI, barisTransaksi, tanggalWIT } from "../shared/rumus.ts";
import type { Barang, IsiPeristiwa, Jenis, Kecamatan, Peristiwa, PenggunaNode, Tarif, Toko, Warga } from "../shared/types.ts";
import { KECAMATAN } from "../shared/types.ts";

const HARI = 86_400_000;
export const PIN_DEMO = "123456";

/** Small deterministic PRNG (mulberry32). */
function prng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// [id, name, unit, base price, air freight, agent commission, cooperative margin] in rupiah per unit (Asumsi).
const KATALOG: [string, string, string, number, number, number, number][] = [
  ["beras", "Beras", "kg", 14000, 9000, 1000, 500],
  ["minyak", "Minyak goreng", "liter", 18000, 8000, 1000, 500],
  ["gula", "Gula pasir", "kg", 17000, 9000, 1000, 500],
  ["garam", "Garam", "bungkus", 5000, 2500, 500, 250],
  ["mi", "Mi instan", "bungkus", 3500, 1500, 250, 250],
  ["sabun", "Sabun mandi", "batang", 4000, 1500, 250, 250],
  ["ikan", "Ikan kaleng", "kaleng", 12000, 4000, 500, 500],
  ["telur", "Telur", "butir", 2500, 1500, 250, 250],
];
const KAMPUNG = ["Atas", "Tengah", "Bawah", "Sungai"];
const NAMA = ["Yohanes", "Maria", "Markus", "Yuliana", "Petrus", "Elisabeth", "Daniel", "Ruth", "Simon", "Agustina",
  "Yakob", "Debora", "Paulus", "Naomi", "Matius", "Ester", "Lukas", "Ribka", "Andreas", "Lidia", "Filipus", "Sara", "Tomas", "Hana"];
const WARGA_PER_KECAMATAN = 120; // demo size; the real organisation has 2,400 residents
const AKTIF: Record<Kecamatan, number> = { A: 0.76, B: 0.62, C: 0.58 }; // A piloted first, so adoption is higher

/** Demo accounts: one kader, agent and shop per district plus organisation-wide staff. */
export function akunDemo(): Omit<PenggunaNode, "pinHash">[] {
  return [
    ...KECAMATAN.flatMap((k) => [
      { id: `kader.${k.toLowerCase()}`, nama: `Kader Kecamatan ${k}`, peran: "kader" as const, kecamatan: k, aktif: true },
      { id: `agen.${k.toLowerCase()}`, nama: `Agen Kecamatan ${k}`, peran: "agen" as const, kecamatan: k, aktif: true },
      { id: `toko.${k.toLowerCase()}`, nama: `Toko Kampung ${k}`, peran: "toko" as const, kecamatan: k, aktif: true },
    ]),
    { id: "keuangan", nama: "Bagian Keuangan", peran: "keuangan", kecamatan: null, aktif: true },
    { id: "logistik", nama: "Kepala Logistik", peran: "logistik", kecamatan: null, aktif: true },
    { id: "manajemen", nama: "Ketua Koperasi", peran: "manajemen", kecamatan: null, aktif: true },
    { id: "admin", nama: "Admin Sistem", peran: "admin", kecamatan: null, aktif: true },
  ];
}

/** Generate the demo event log relative to `sekarang`. */
export function buatPeristiwaDemo(sekarang = Date.now()): Peristiwa[] {
  const r = prng(2027);
  const out: Peristiwa[] = [];
  let n = 0;
  const pilih = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];

  /** ISO time `hariLalu` days ago at a WIT hour, never in the future. */
  const waktu = (hariLalu: number, jamWIT = 8 + r() * 8): number => {
    const tgl = tanggalWIT(new Date(sekarang - hariLalu * HARI).toISOString());
    const t = Date.parse(`${tgl}T00:00:00Z`) + (jamWIT - 9) * 3_600_000;
    return Math.min(t, sekarang - 3_600_000);
  };

  /** Append one event; most reach a server within hours, ~3% take over a day (N2). */
  const tambah = <J extends Jenis>(jenis: J, data: IsiPeristiwa[J], t: number, kecamatan: Kecamatan | null, petugasId: string) => {
    const tunda = r() < 0.03 ? (26 + r() * 24) * 3_600_000 : (0.1 + r() * 6) * 3_600_000;
    out.push({
      id: `seed-${++n}`, jenis, data, kecamatan, petugasId, perangkatId: "seed",
      dibuatPada: new Date(t).toISOString(), diterimaPada: new Date(Math.min(t + tunda, sekarang)).toISOString(),
    } as Peristiwa);
  };

  // Catalogue, published tariffs and shops (registered three months ago).
  const awal = sekarang - 90 * HARI, awalIso = new Date(awal).toISOString();
  const tarif = new Map<string, Tarif>();
  for (const [id, nama, satuan, hargaDasar, ongkosAngkut, komisiAgen, marginKoperasi] of KATALOG) {
    tambah("barang", { id, nama, satuan, ikon: id, diubahPada: awalIso } satisfies Barang, awal, null, "admin");
    const t: Tarif = { barangId: id, hargaDasar, ongkosAngkut, komisiAgen, marginKoperasi, diubahPada: awalIso };
    tarif.set(id, t);
    tambah("tarif", t, awal, null, "admin");
  }

  for (const k of KECAMATAN) {
    const kader = `kader.${k.toLowerCase()}`, agen = `agen.${k.toLowerCase()}`, tokoUser = `toko.${k.toLowerCase()}`;
    const toko: Toko[] = ["Atas", "Bawah"].map((kp) => ({ id: `toko-${k}-${kp.toLowerCase()}`, nama: `Toko Kampung ${kp}`, kampung: kp, kecamatan: k, diubahPada: awalIso }));
    toko.forEach((t) => tambah("toko", t, awal, k, "logistik"));

    // Residents and their transactions; settlement of flow "masuk" after 0.5-8 days.
    const trxBulan = new Map<string, number>();
    for (let i = 1; i <= WARGA_PER_KECAMATAN; i++) {
      const w: Warga = {
        id: `warga-${k}-${i}`, nomor: `${k}-${String(i).padStart(4, "0")}`, nama: `${pilih(NAMA)} ${String.fromCharCode(65 + Math.floor(r() * 26))}.`,
        kampung: pilih(KAMPUNG), kecamatan: k, ...(r() < 0.4 ? { hp: `08${Math.floor(1e9 + r() * 9e9)}` } : {}), diubahPada: awalIso,
      };
      tambah("warga", w, awal + i * 60_000, k, kader);
      const hari: number[] = [];
      if (r() < AKTIF[k]) for (let j = 0; j < 1 + Math.floor(r() * 3); j++) hari.push(1 + r() * 28);
      if (r() < 0.7) for (let j = 0; j < 1 + Math.floor(r() * 2); j++) hari.push(31 + r() * 28);
      for (const h of hari) {
        const t = waktu(h);
        const dipilih = [...KATALOG].sort(() => r() - 0.5).slice(0, 1 + Math.floor(r() * 3));
        const baris = dipilih.map(([id]) => barisTransaksi(id, id === "telur" ? 5 + Math.floor(r() * 15) : 1 + Math.floor(r() * 5), tarif.get(id)!));
        const total = baris.reduce((s, b) => s + b.subtotal, 0);
        const trxId = `seed-${n + 1}`;
        tambah("transaksi", { wargaId: w.id, baris, total, mandiri: r() < 0.55 }, t, k, kader);
        const bulan = tanggalWIT(new Date(t).toISOString()).slice(0, 7);
        trxBulan.set(bulan, (trxBulan.get(bulan) ?? 0) + 1);
        const bayar = t + (0.5 + r() * 7.5) * HARI;
        if (r() < 0.85 && bayar < sekarang) tambah("pelunasan", { refId: trxId, alur: "masuk", jumlah: total }, bayar, k, "keuangan");
      }
    }

    // Daily shipments: due in 3 days; ~6% late, ~5% damaged or short. Commission paid after 3-8 days.
    for (let h = 58; h >= 1; h--) {
      const t = waktu(h);
      const jadwal = tanggalWIT(new Date(t + 3 * HARI).toISOString());
      const kirimId = `seed-${n + 1}`;
      const komisi = 150_000 + Math.floor(r() * 15) * 10_000;
      const barang = [...KATALOG].sort(() => r() - 0.5).slice(0, 3).map(([id]) => ({ barangId: id, jumlah: 20 + Math.floor(r() * 80) }));
      tambah("pengiriman", { kode: `KRM-${k}-${String(n + 1).padStart(5, "0")}`, tokoId: pilih(toko).id, barang, jadwalTiba: jadwal, komisi }, t, k, agen);
      const geser = r() < 0.06 ? 1 : -Math.floor(r() * 2);
      const tiba = Date.parse(`${jadwal}T00:00:00Z`) + geser * HARI + (10 - 9) * 3_600_000;
      if (tiba < sekarang) {
        const mutu = r() < 0.05 ? pilih(["rusak", "kurang"] as const) : "baik";
        tambah("penerimaan", { pengirimanId: kirimId, mutu, ...(mutu !== "baik" ? { catatan: "Kemasan basah karena hujan" } : {}) }, tiba, k, tokoUser);
        const bayar = t + (3 + r() * 5) * HARI;
        if (r() < 0.8 && bayar < sekarang) tambah("pelunasan", { refId: kirimId, alur: "keluar", jumlah: komisi }, bayar, k, "keuangan");
      }
    }

    // Weekly physical stock counts: |system - physical| around 6.5% on average (M1).
    for (let minggu = 8; minggu >= 1; minggu--) {
      for (let s = 0; s < 3; s++) {
        const fisik = 50 + Math.floor(r() * 150);
        const catatanSistem = Math.round(fisik * (1 + (r() * 2 - 1) * 0.13));
        tambah("hitungFisik", { barangId: pilih(KATALOG)[0], lokasi: `Gudang Kecamatan ${k}`, catatanSistem, fisik }, waktu(minggu * 7 - s), k, "logistik");
      }
    }

    // Monthly operating cost: about 108% of the baseline cost per transaction (M5).
    for (const [bulan, jumlahTrx] of trxBulan) {
      const jumlah = Math.round(jumlahTrx * BASELINE_BIAYA_PER_TRANSAKSI * (1.04 + r() * 0.08));
      const akhirBulan = Date.parse(`${bulan}-28T01:00:00Z`);
      tambah("biayaOperasional", { bulan, jumlah }, Math.min(akhirBulan, sekarang - 3_600_000), k, "keuangan");
    }
  }
  return out.sort((a, b) => a.dibuatPada.localeCompare(b.dibuatPada));
}

// ---------- CLI ----------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { reset: { type: "boolean", default: false }, dasar: { type: "boolean", default: false } } });
  const dataDir = fileURLToPath(new URL("./data", import.meta.url));
  if (values.reset && existsSync(dataDir)) {
    // District nodes hold cursors into the central log, so they must be reset together with it.
    for (const f of readdirSync(dataDir, { withFileTypes: true }).filter((d) => /\.sqlite(-wal|-shm)?$/.test(d.name))) {
      rmSync(join(dataDir, f.name));
    }
  }
  const db = bukaDb(join(dataDir, "pusat.sqlite"));
  const ada = (db.prepare("SELECT COUNT(*) AS n FROM peristiwa").get() as { n: number }).n;
  if (ada > 0) {
    console.error(`Database pusat sudah berisi ${ada} peristiwa. Jalankan dengan --reset untuk mengulang data demo.`);
    process.exit(1);
  }
  const akun = akunDemo().filter((a) => !values.dasar || a.peran === "admin");
  const pin = values.dasar ? String(randomInt(1_000_000)).padStart(6, "0") : PIN_DEMO;
  for (const a of akun) simpanPengguna(db, { ...a, pinHash: hashPin(pin) });
  const log = buatPeristiwaDemo().filter((e) => !values.dasar || ["barang", "tarif", "toko"].includes(e.jenis));
  simpan(db, log, "lokal");
  console.log(`Seed selesai: ${akun.length} akun${values.dasar ? ` (${akun[0].id})` : ""}, PIN ${pin}, ${log.length} peristiwa.`);
}
