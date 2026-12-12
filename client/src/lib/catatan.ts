// Business records in readable form for the history screens (N6): code, short description, and who voided them.
import type { Jenis, Peristiwa, PeristiwaDari } from "../../../shared/types.ts";
import { kodeTransaksi, rupiah, type Keadaan } from "../../../shared/rumus.ts";

export const LABEL_JENIS: Partial<Record<Jenis, string>> = {
  warga: "Warga baru", transaksi: "Transaksi", pelunasan: "Pembayaran", pengiriman: "Pengiriman",
  penerimaan: "Penerimaan barang", koreksi: "Pembatalan",
  hitungFisik: "Hitung fisik", biayaOperasional: "Biaya operasional", tarif: "Tarif",
};

/** Date and time in the reader's time zone, e.g. "12 Des 2026, 14.30". */
export const waktu = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

export interface Catatan {
  e: Peristiwa;
  kode: string; // code printed on the receipt or label; empty for kinds without one
  rincian: string;
  koreksi?: PeristiwaDari<"koreksi">; // set when voided
}

/** Every record that can appear in the history, voided ones included, newest first. */
export function susunCatatan(k: Keadaan): Catatan[] {
  const semua: Peristiwa[] = [...k.transaksi, ...k.pelunasan, ...k.pengiriman, ...k.penerimaan, ...k.hitungFisik, ...k.biayaOperasional, ...k.batal];
  const menurutId = new Map(semua.map((e) => [e.id, e]));

  /** Code of a transaction or shipment, also for the records that refer to one. */
  const kode = (e: Peristiwa | undefined): string =>
    e?.jenis === "transaksi" ? kodeTransaksi(e.id) : e?.jenis === "pengiriman" ? e.data.kode
    : e?.jenis === "pelunasan" ? kode(menurutId.get(e.data.refId)) : e?.jenis === "penerimaan" ? kode(menurutId.get(e.data.pengirimanId)) : "";

  /** One-line description per kind. */
  const rincian = (e: Peristiwa): string => {
    switch (e.jenis) {
      case "transaksi": return `${k.warga.get(e.data.wargaId)?.nama ?? "Warga"} · ${rupiah(e.data.total)}`;
      case "pelunasan": return `${e.data.alur === "keluar" ? "Koperasi → agen" : "Warga → koperasi"} · ${rupiah(e.data.jumlah)}`;
      case "pengiriman": return `${k.toko.get(e.data.tokoId)?.nama ?? "Toko"} · tiba ${e.data.jadwalTiba}`;
      case "penerimaan": return `Keadaan ${e.data.mutu}${e.data.catatan ? ` · ${e.data.catatan}` : ""}`;
      case "hitungFisik": return `${k.barang.get(e.data.barangId)?.nama ?? "Barang"} · ${e.data.lokasi} · catatan ${e.data.catatanSistem}, fisik ${e.data.fisik}`;
      case "biayaOperasional": return `Bulan ${e.data.bulan} · ${rupiah(e.data.jumlah)}`;
      default: return "";
    }
  };
  return semua.map((e) => ({ e, kode: kode(e), rincian: rincian(e), koreksi: k.dibatalkan.get(e.id) }))
    .sort((a, b) => b.e.dibuatPada.localeCompare(a.e.dibuatPada));
}
