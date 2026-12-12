// Formulas shared by the offline client and the servers, so a tariff or a KPI is computed identically everywhere.
// KPI definitions follow the report's measurement matrix (Table 2.4); targets and baselines are the MOV statement.
import type {
  BarisTransaksi, Barang, Jenis, Kecamatan, Peran, Peristiwa, PeristiwaDari, RincianTarif, Tarif, Toko, Warga,
} from "./types.ts";
import { JENIS_MASTER } from "./types.ts";

/** M5 baseline: operating cost per transaction before the system, in rupiah. (Asumsi) — set from the baseline study. */
export const BASELINE_BIAYA_PER_TRANSAKSI = 15_000;

const HARI_MS = 86_400_000;
const WIT_MS = 9 * 3_600_000; // Papua uses WIT (UTC+9); delivery dates are judged on the local calendar

// ---------- tariff (F3) ----------

/** Per-unit tariff breakdown; the total is always the sum of the published components. */
export function rincianTarif(t: Tarif): RincianTarif {
  const { hargaDasar, ongkosAngkut, komisiAgen, marginKoperasi } = t;
  return { hargaDasar, ongkosAngkut, komisiAgen, marginKoperasi, perSatuan: hargaDasar + ongkosAngkut + komisiAgen + marginKoperasi };
}

/** One transaction line with the tariff frozen at recording time. */
export function barisTransaksi(barangId: string, jumlah: number, t: Tarif): BarisTransaksi {
  const tarif = rincianTarif(t);
  return { barangId, jumlah, tarif, subtotal: tarif.perSatuan * jumlah };
}

/** Rupiah formatting for receipts and dashboards, e.g. 125000 -> "Rp125.000". */
export function rupiah(n: number): string {
  return "Rp" + Math.round(n).toLocaleString("id-ID");
}

/** Short human-readable code of a transaction, printed under its receipt QR (e.g. "T-9F2A71C0"). */
export function kodeTransaksi(id: string): string {
  return "T-" + id.replace(/[^0-9a-zA-Z]/g, "").slice(-8).toUpperCase();
}

/** Calendar date (YYYY-MM-DD) of an ISO time in WIT. */
export function tanggalWIT(iso: string): string {
  return new Date(Date.parse(iso) + WIT_MS).toISOString().slice(0, 10);
}

// ---------- state from events ----------

export interface Keadaan {
  warga: Map<string, Warga>;
  barang: Map<string, Barang>;
  tarif: Map<string, Tarif>; // keyed by barangId
  toko: Map<string, Toko>;
  transaksi: PeristiwaDari<"transaksi">[];
  pelunasan: PeristiwaDari<"pelunasan">[];
  pengiriman: PeristiwaDari<"pengiriman">[];
  penerimaan: PeristiwaDari<"penerimaan">[];
  hitungFisik: PeristiwaDari<"hitungFisik">[];
  biayaOperasional: PeristiwaDari<"biayaOperasional">[];
  dibatalkan: Map<string, PeristiwaDari<"koreksi">>; // voided id -> the koreksi that voided it
  batal: Peristiwa[]; // voided records, kept for the audit trail (N6) and ignored by every formula
}

/** Key a master record is stored under (tariffs are one per product). */
function kunciMaster(e: Peristiwa): string {
  return e.jenis === "tarif" ? e.data.barangId : (e.data as { id: string }).id;
}

/** Fold an event log into current state: master data last-write-wins, voided business events dropped. */
export function bangunKeadaan(semua: Iterable<Peristiwa>): Keadaan {
  const list = [...semua];
  const dibatalkan = pertamaPer(list.filter((e) => e.jenis === "koreksi"), (e) => e.data.refId);
  const master = new Map<string, Peristiwa>(); // "jenis:key" -> winning event
  const k: Keadaan = {
    warga: new Map(), barang: new Map(), tarif: new Map(), toko: new Map(),
    transaksi: [], pelunasan: [], pengiriman: [], penerimaan: [], hitungFisik: [], biayaOperasional: [], dibatalkan, batal: [],
  };

  for (const e of list) {
    if (JENIS_MASTER.includes(e.jenis)) {
      // Last write wins on diubahPada; ties broken by event id so every device picks the same winner.
      const key = `${e.jenis}:${kunciMaster(e)}`;
      const lama = master.get(key);
      const baru = (e.data as { diubahPada: string }).diubahPada;
      const lamaT = lama && (lama.data as { diubahPada: string }).diubahPada;
      if (!lama || baru > lamaT! || (baru === lamaT && e.id > lama.id)) master.set(key, e);
    } else if (e.jenis !== "koreksi") {
      (dibatalkan.has(e.id) ? k.batal : k[e.jenis] as Peristiwa[]).push(e);
    }
  }
  for (const e of master.values()) {
    if (e.jenis === "warga") k.warga.set(e.data.id, e.data);
    else if (e.jenis === "barang") k.barang.set(e.data.id, e.data);
    else if (e.jenis === "tarif") k.tarif.set(e.data.barangId, e.data);
    else if (e.jenis === "toko") k.toko.set(e.data.id, e.data);
  }
  return k;
}

/**
 * Earliest event per key. Two offline devices can settle the same bill or confirm the same shipment twice;
 * only the first one counts, so duplicates never skew M2/M3.
 */
export function pertamaPer<E extends Peristiwa>(xs: E[], kunci: (e: E) => string): Map<string, E> {
  const m = new Map<string, E>();
  for (const e of xs) {
    const lama = m.get(kunci(e));
    if (!lama || e.dibuatPada < lama.dibuatPada) m.set(kunci(e), e);
  }
  return m;
}

// ---------- KPI (MOV M1-M5 + supporting indicators) ----------

export type StatusKpi = "tercapai" | "membaik" | "belum" | "kosong";

export interface NilaiKpi {
  kode: string;
  nama: string;
  nilai: number | null; // null when there is no data in the window
  satuan: "%" | "hari";
  baseline: number;
  target: number;
  arah: "turun" | "naik"; // which direction is better
  status: StatusKpi;
  n: number; // sample size behind the value
}

export interface OpsiKpi {
  sekarang: Date;
  kecamatan?: Kecamatan | null; // null/undefined = all pilot districts
  hari?: number; // rolling window, default 30 days
  baselineBiayaPerTransaksi: number; // M5 baseline in rupiah (measured in the baseline study)
  jumlahAgen?: number; // registered agents, for the "agen mencatat" indicator
}

export interface HasilKpi {
  mov: NilaiKpi[]; // M1, M2, M2a, M2b, M3, M4, M5
  pendukung: NilaiKpi[]; // warga mandiri, agen mencatat, sinkron 24 jam, transparansi tarif
}

/** Status against target and baseline. */
function status(nilai: number | null, n: number, baseline: number, target: number, arah: "turun" | "naik"): StatusKpi {
  if (nilai === null || n === 0) return "kosong";
  const lebihBaik = (a: number, b: number) => (arah === "turun" ? a <= b : a >= b);
  if (lebihBaik(nilai, target)) return "tercapai";
  if (arah === "turun" ? nilai < baseline : nilai > baseline) return "membaik";
  return "belum";
}

/** Build one KPI record. */
function kpi(kode: string, nama: string, nilai: number | null, n: number, satuan: "%" | "hari",
  baseline: number, target: number, arah: "turun" | "naik"): NilaiKpi {
  const v = nilai === null ? null : Math.round(nilai * 10) / 10;
  return { kode, nama, nilai: v, satuan, baseline, target, arah, status: status(v, n, baseline, target, arah), n };
}

/** Mean of a list, or null when empty. */
const rata = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Compute the MOV indicators over a rolling window, optionally for one district. */
export function hitungKpi(k: Keadaan, o: OpsiKpi): HasilKpi {
  const akhir = o.sekarang.getTime();
  const awal = akhir - (o.hari ?? 30) * HARI_MS;
  const diJendela = (e: Peristiwa) => {
    const t = Date.parse(e.dibuatPada);
    return t >= awal && t <= akhir && (!o.kecamatan || e.kecamatan === o.kecamatan);
  };

  // M1: mean |system - physical| / physical over sampled counts.
  const fisik = k.hitungFisik.filter(diJendela).filter((e) => e.data.fisik > 0);
  const m1 = rata(fisik.map((e) => (Math.abs(e.data.catatanSistem - e.data.fisik) / e.data.fisik) * 100));

  // M2: days from the bill (transaksi or pengiriman) being recorded to its settlement, per flow.
  const tagihan = new Map<string, Peristiwa>([...k.transaksi, ...k.pengiriman].map((e) => [e.id, e]));
  const lunas = [...pertamaPer(k.pelunasan, (p) => p.data.refId).values()].filter(diJendela).flatMap((p) => {
    const ref = tagihan.get(p.data.refId);
    return ref ? [{ alur: p.data.alur, hari: (Date.parse(p.dibuatPada) - Date.parse(ref.dibuatPada)) / HARI_MS }] : [];
  });
  const hariAlur = (a?: "keluar" | "masuk") => lunas.filter((x) => !a || x.alur === a).map((x) => x.hari);

  // M3: share of received shipments that were late (WIT calendar) or not in good condition.
  const kirim = new Map(k.pengiriman.map((e) => [e.id, e]));
  const terima = [...pertamaPer(k.penerimaan, (r) => r.data.pengirimanId).values()]
    .filter(diJendela).filter((e) => kirim.has(e.data.pengirimanId));
  const gagal = terima.filter((e) => {
    const p = kirim.get(e.data.pengirimanId)!;
    return e.data.mutu !== "baik" || tanggalWIT(e.dibuatPada) > p.data.jadwalTiba;
  });
  const m3 = terima.length ? (gagal.length / terima.length) * 100 : null;

  // M4: registered residents (as of now) who transacted in the window.
  const warga = [...k.warga.values()].filter((w) => !o.kecamatan || w.kecamatan === o.kecamatan);
  const trx = k.transaksi.filter(diJendela);
  const aktif = new Set(trx.map((e) => e.data.wargaId));
  const m4 = warga.length ? (warga.filter((w) => aktif.has(w.id)).length / warga.length) * 100 : null;

  // M5: operating cost per transaction over the latest (up to 3) months with cost data, as % of baseline.
  const biaya = k.biayaOperasional.filter((e) => !o.kecamatan || e.kecamatan === o.kecamatan);
  const bulan = [...new Set(biaya.map((e) => e.data.bulan))].sort().slice(-3);
  const totalBiaya = biaya.filter((e) => bulan.includes(e.data.bulan)).reduce((s, e) => s + e.data.jumlah, 0);
  const trxBulan = k.transaksi.filter((e) => (!o.kecamatan || e.kecamatan === o.kecamatan)
    && bulan.includes(tanggalWIT(e.dibuatPada).slice(0, 7))).length;
  const m5 = trxBulan && o.baselineBiayaPerTransaksi ? (totalBiaya / trxBulan / o.baselineBiayaPerTransaksi) * 100 : null;

  // Supporting indicators (report 2.3).
  const mandiri = trx.length ? (trx.filter((e) => e.data.mandiri).length / trx.length) * 100 : null;
  const agenAktif = new Set(k.pengiriman.filter(diJendela).map((e) => e.petugasId)).size;
  const agen = o.jumlahAgen ? (agenAktif / o.jumlahAgen) * 100 : null;
  const bisnis = [...trx, ...k.pelunasan, ...k.pengiriman, ...k.penerimaan].filter(diJendela)
    .filter((e) => e.diterimaPada || akhir - Date.parse(e.dibuatPada) > HARI_MS); // pending < 24h is not late yet
  const tepat = bisnis.filter((e) => e.diterimaPada && Date.parse(e.diterimaPada) - Date.parse(e.dibuatPada) <= HARI_MS);
  const sinkron = bisnis.length ? (tepat.length / bisnis.length) * 100 : null;
  const transparan = trx.filter((e) => e.data.baris.length > 0 && e.data.baris.every((b) => b.tarif.perSatuan > 0
    && b.tarif.perSatuan === b.tarif.hargaDasar + b.tarif.ongkosAngkut + b.tarif.komisiAgen + b.tarif.marginKoperasi));
  const tarifOk = trx.length ? (transparan.length / trx.length) * 100 : null;

  return {
    mov: [
      kpi("M1", "Selisih catatan operasional", m1, fisik.length, "%", 14, 5, "turun"),
      kpi("M2", "Siklus pembayaran", rata(hariAlur()), lunas.length, "hari", 14, 5, "turun"),
      kpi("M2a", "Pembayaran koperasi → agen/toko", rata(hariAlur("keluar")), hariAlur("keluar").length, "hari", 14, 5, "turun"),
      kpi("M2b", "Pembayaran warga/toko → koperasi", rata(hariAlur("masuk")), hariAlur("masuk").length, "hari", 14, 5, "turun"),
      kpi("M3", "Kegagalan standar layanan", m3, terima.length, "%", 17, 8, "turun"),
      kpi("M4", "Warga bertransaksi lewat sistem", m4, warga.length, "%", 0, 80, "naik"),
      kpi("M5", "Biaya per transaksi (indeks)", m5, trxBulan, "%", 100, 100, "turun"),
    ],
    pendukung: [
      kpi("P1", "Warga bertransaksi mandiri", mandiri, trx.length, "%", 0, 80, "naik"),
      kpi("P2", "Agen mencatat pengiriman", agen, o.jumlahAgen ?? 0, "%", 0, 90, "naik"),
      kpi("P3", "Tersinkron ≤24 jam", sinkron, bisnis.length, "%", 0, 98, "naik"),
      kpi("P4", "Transaksi dengan rincian tarif", tarifOk, trx.length, "%", 0, 100, "naik"),
    ],
  };
}

/** Event kinds a role may create; servers enforce this on upload. */
export const BOLEH_MEMBUAT: Record<Jenis, readonly string[]> = {
  warga: ["kader", "agen", "admin"],
  barang: ["admin", "manajemen"],
  tarif: ["admin", "manajemen"],
  toko: ["admin", "logistik"],
  transaksi: ["kader", "agen"],
  pelunasan: ["keuangan", "kader", "agen"],
  pengiriman: ["agen", "logistik"],
  penerimaan: ["toko", "logistik"],
  hitungFisik: ["logistik", "keuangan"],
  biayaOperasional: ["keuangan"],
  koreksi: ["kader", "agen", "toko", "keuangan", "logistik", "admin"], // which records: see alasanTolakBatal
};

// ---------- voiding a record (N6) ----------

/** Fixed reasons: quick to pick on a phone, and free text could leak a resident's name to roles that must not see it. */
export const ALASAN_KOREKSI = ["Salah isi", "Tercatat dua kali", "Tidak jadi"] as const;

/** Kinds an office role may void at any time, whoever recorded them. Kinds missing here cannot be voided at all. */
const BATAL_KANTOR: Partial<Record<Peran, readonly Jenis[]>> = {
  keuangan: ["transaksi", "pelunasan", "biayaOperasional"],
  logistik: ["pengiriman", "penerimaan", "hitungFisik"],
  admin: ["transaksi", "pelunasan", "biayaOperasional", "pengiriman", "penerimaan", "hitungFisik"],
};
const JAM_BATAL_SENDIRI = 24;

/**
 * Why `p` may not void `e` at time `waktu`, or null when allowed. Others may void only their own records within
 * 24 hours: nobody can quietly drop an old late delivery to improve M3. `aktif` holds the records still in force;
 * a settled bill or a received shipment must first have that later record voided.
 */
export function alasanTolakBatal(e: Peristiwa, p: { id: string; peran: Peran }, waktu: string, aktif: Peristiwa[]): string | null {
  if (!BATAL_KANTOR.admin!.includes(e.jenis)) return "Jenis catatan ini tidak bisa dibatalkan";
  if (!BATAL_KANTOR[p.peran]?.includes(e.jenis)) {
    const bagian = BATAL_KANTOR.keuangan!.includes(e.jenis) ? "keuangan" : "logistik";
    if (e.petugasId !== p.id) return `Hanya pencatatnya atau bagian ${bagian} yang bisa membatalkan`;
    if (Date.parse(waktu) - Date.parse(e.dibuatPada) > JAM_BATAL_SENDIRI * 3_600_000) {
      return `Sudah lewat ${JAM_BATAL_SENDIRI} jam. Minta bagian ${bagian} untuk membatalkan`;
    }
  }
  if (aktif.some((x) => x.jenis === "pelunasan" && x.data.refId === e.id)) return "Sudah dibayar. Batalkan pembayarannya dulu";
  if (aktif.some((x) => x.jenis === "penerimaan" && x.data.pengirimanId === e.id)) return "Sudah diterima toko. Batalkan penerimaannya dulu";
  return null;
}
