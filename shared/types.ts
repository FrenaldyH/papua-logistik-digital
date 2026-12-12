// Shared data contract for the field app (client) and the node/central servers.
// Everything that syncs is an immutable event (Peristiwa). Master data (warga, barang, tarif, toko)
// travels as events too and is resolved last-write-wins by `diubahPada`; business records
// (transaksi, pelunasan, pengiriman, ...) are never edited, only voided by a `koreksi` event (audit trail N6).

/** Pilot districts (report G3). */
export type Kecamatan = "A" | "B" | "C";
export const KECAMATAN: readonly Kecamatan[] = ["A", "B", "C"];

/** User roles (report Table 4.1 / 4.3). */
export type Peran = "kader" | "agen" | "toko" | "keuangan" | "logistik" | "manajemen" | "admin";
export const PERAN: readonly Peran[] = ["kader", "agen", "toko", "keuangan", "logistik", "manajemen", "admin"];
/** Field roles belong to one district and use the mobile app; the others are organisation-wide staff. */
export const PERAN_LAPANGAN: readonly Peran[] = ["kader", "agen", "toko"];

/** Payment flows (report G6): keluar = koperasi -> agen/toko (M2a), masuk = warga/toko -> koperasi (M2b). */
export type Alur = "keluar" | "masuk";

/** Quality verdict recorded when a shipment arrives (F5). */
export type Mutu = "baik" | "rusak" | "kurang";

// ---------- master data ----------

export interface Warga {
  id: string;
  nomor: string; // member number printed on the QR card, e.g. "A-0001"
  nama: string;
  kampung: string;
  kecamatan: Kecamatan;
  hp?: string; // optional: many residents have no phone (G10)
  diubahPada: string; // ISO time, last-write-wins key
}

export interface Barang {
  id: string;
  nama: string;
  satuan: string; // "kg", "liter", ...
  ikon: string; // key of the pictogram drawn by the client
  diubahPada: string;
}

/** Published tariff per unit, in rupiah (F3: transparent breakdown, report 4.4 "rumus tarif dipublikasikan"). */
export interface Tarif {
  barangId: string;
  hargaDasar: number;
  ongkosAngkut: number; // pioneer-flight freight share
  komisiAgen: number;
  marginKoperasi: number;
  diubahPada: string;
}

export interface Toko {
  id: string;
  nama: string;
  kampung: string;
  kecamatan: Kecamatan;
  diubahPada: string;
}

// ---------- business events ----------

/** Tariff breakdown frozen into a transaction line, so old receipts stay correct after a price change. */
export interface RincianTarif {
  hargaDasar: number;
  ongkosAngkut: number;
  komisiAgen: number;
  marginKoperasi: number;
  perSatuan: number;
}

export interface BarisTransaksi {
  barangId: string;
  jumlah: number;
  tarif: RincianTarif;
  subtotal: number;
}

/** Payload of each event kind. The key is the `jenis` discriminant. */
export interface IsiPeristiwa {
  warga: Warga;
  barang: Barang;
  tarif: Tarif;
  toko: Toko;
  /** F2: a distribution transaction for one resident; doubles as the bill of flow `masuk`. */
  transaksi: { wargaId: string; baris: BarisTransaksi[]; total: number; mandiri: boolean };
  /** F4: settles a transaksi (alur masuk) or the agent commission of a pengiriman (alur keluar). */
  pelunasan: { refId: string; alur: Alur; jumlah: number };
  /** F5/F6: shipment to a village shop; `kode` is printed as QR on the label. Doubles as bill of flow `keluar`. */
  pengiriman: { kode: string; tokoId: string; barang: { barangId: string; jumlah: number }[]; jadwalTiba: string; komisi: number };
  /** F5: arrival confirmation by the shop or quality officer. */
  penerimaan: { pengirimanId: string; mutu: Mutu; catatan?: string };
  /** M1 source: a sampled physical count compared with the system record. */
  hitungFisik: { barangId: string; lokasi: string; catatanSistem: number; fisik: number };
  /** M5 source: monthly operating cost of distribution, in rupiah. */
  biayaOperasional: { bulan: string; jumlah: number }; // bulan = "YYYY-MM"
  /** N6: voids an earlier business event instead of editing it. */
  koreksi: { refId: string; alasan: string };
}

export type Jenis = keyof IsiPeristiwa;

/** Event envelope. `seq` and `diterimaPada` are set by the first server that stores the event. */
export type Peristiwa = {
  [J in Jenis]: {
    id: string;
    jenis: J;
    data: IsiPeristiwa[J];
    kecamatan: Kecamatan | null; // null = organisation-wide (tariffs, catalogue)
    petugasId: string; // user who recorded it
    perangkatId: string; // device that recorded it
    dibuatPada: string; // ISO time on the device
    diterimaPada?: string; // ISO time when a server first stored it (sync latency, N2)
  };
}[Jenis];

/** Narrow an event union to one kind. */
export type PeristiwaDari<J extends Jenis> = Extract<Peristiwa, { jenis: J }>;

/** Event kinds that are master data (last-write-wins) rather than immutable business records. */
export const JENIS_MASTER: readonly Jenis[] = ["warga", "barang", "tarif", "toko"];

// ---------- sync protocol ----------

export interface PermintaanSinkron {
  cursor: number; // highest server seq the caller already has
  server?: string; // id of the database that cursor belongs to; a replaced server (R8) ignores foreign cursors
  peristiwa: Peristiwa[]; // events the caller has not uploaded yet
}

export interface BalasanSinkron {
  server: string; // id of this server's database
  cursor: number; // new highest seq
  peristiwa: Peristiwa[]; // events with seq > request cursor (one page)
  lagi: boolean; // more pages remain: call again with the new cursor
  diterima: string[]; // ids of uploaded events now stored (or already stored)
  ditolak: { id: string; alasan: string }[]; // uploaded events refused by validation or permission
}

/** A user as replicated from the central server to a district node, so the node can log users in offline. */
export interface PenggunaNode {
  id: string;
  nama: string;
  peran: Peran;
  kecamatan: Kecamatan | null;
  pinHash: string;
  aktif: boolean;
}

/** User as shown to the admin: never includes the PIN hash. */
export type PenggunaAdmin = Omit<PenggunaNode, "pinHash">;

/** Admin request to create (`baru`) or change a user. `pin` is only sent when it is set or reset. */
export interface PermintaanPengguna extends PenggunaAdmin {
  baru: boolean;
  pin?: string;
}

/** GET /api/status. Central reports its nodes; a node reports its own district. */
export interface StatusServer {
  peran: "pusat" | "node";
  kecamatan: Kecamatan | null;
  jumlahPeristiwa: number;
  jumlahAgen: Partial<Record<Kecamatan, number>>; // active agents per district (indicator P2)
  node?: Record<Kecamatan, string | null>; // central only: last contact per node
}

/** Node -> central sync (ADR-6, second tier). Authenticated with the shared node key. */
export interface PermintaanNode extends PermintaanSinkron {
  kecamatan: Kecamatan;
}

export interface BalasanNode extends BalasanSinkron {
  pengguna: PenggunaNode[];
}

export interface Sesi {
  token: string;
  pengguna: { id: string; nama: string; peran: Peran; kecamatan: Kecamatan | null };
}
