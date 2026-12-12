// Field home screen: big icon tiles per role, connection badge always visible (N3, low-literacy guidance).
import { useState } from "react";
import { History, LogOut, PackageCheck, RefreshCw, ShoppingBasket, Truck, UserPlus, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Peran, Sesi } from "../../../shared/types.ts";
import { keluar } from "../lib/sesi.ts";
import { useKeadaan } from "../lib/keadaan.ts";
import { pindah } from "../lib/rute.ts";
import { BadgeKoneksi, BilahAtas, PeringatanDitolak, Petak, RingkasanGalat } from "../ui.tsx";

export interface ItemMenu { rute: string; label: string; ikon: LucideIcon; keterangan: string }

export const MENU: Record<string, ItemMenu> = {
  warga: { rute: "/warga/baru", label: "Daftar Warga", ikon: UserPlus, keterangan: "Warga baru + kartu QR" },
  transaksi: { rute: "/transaksi", label: "Transaksi Baru", ikon: ShoppingBasket, keterangan: "Catat barang untuk warga" },
  pembayaran: { rute: "/pembayaran", label: "Pembayaran", ikon: Wallet, keterangan: "Tagihan dan pelunasan" },
  pengiriman: { rute: "/pengiriman", label: "Pengiriman", ikon: Truck, keterangan: "Kirim barang ke toko" },
  terima: { rute: "/terima", label: "Terima Barang", ikon: PackageCheck, keterangan: "Pindai QR pengiriman" },
  riwayat: { rute: "/riwayat", label: "Riwayat", ikon: History, keterangan: "Lihat atau batalkan catatan" },
  sinkron: { rute: "/sinkron", label: "Sinkron", ikon: RefreshCw, keterangan: "Kirim dan ambil data" },
};

/** Which tiles each field role sees. */
export const MENU_PERAN: Partial<Record<Peran, string[]>> = {
  kader: ["transaksi", "warga", "pembayaran", "riwayat", "sinkron"],
  agen: ["transaksi", "pengiriman", "pembayaran", "warga", "riwayat", "sinkron"],
  toko: ["terima", "riwayat", "sinkron"],
};

/** Home screen for kader, agen and shop accounts. */
export default function Beranda({ sesi }: { sesi: Sesi }) {
  const k = useKeadaan();
  const [galat, setGalat] = useState<string | null>(null);
  const { pengguna } = sesi;
  const jumlahWarga = [...k.warga.values()].filter((w) => w.kecamatan === pengguna.kecamatan).length;

  /** Log out, or explain why not (pending records). */
  async function cobaKeluar() {
    try {
      await keluar();
    } catch (err) {
      setGalat((err as Error).message);
    }
  }

  return (
    <>
      <BilahAtas judul="PapuaLogistik" kanan={
        <button onClick={cobaKeluar} className="flex min-h-12 items-center gap-1 rounded-lg px-3 hover:bg-utama-gelap">
          <LogOut aria-hidden size={20} /> Keluar
        </button>} />
      <main className="mx-auto max-w-md p-4">
        <RingkasanGalat galat={galat ? [{ pesan: galat }] : []} />
        <p className="text-2xl font-bold">Halo, {pengguna.nama}</p>
        <p className="mb-3 text-redup">
          Kecamatan {pengguna.kecamatan}{pengguna.peran !== "toko" && (k.siap ? ` · ${jumlahWarga} warga terdaftar` : " · memuat…")}
        </p>
        <BadgeKoneksi />
        <PeringatanDitolak />
        <nav aria-label="Menu utama" className="mt-5 grid grid-cols-2 gap-3">
          {(MENU_PERAN[pengguna.peran] ?? []).map((kunci) => {
            const m = MENU[kunci];
            return <Petak key={kunci} ikon={m.ikon} label={m.label} keterangan={m.keterangan} onClick={() => pindah(m.rute)} />;
          })}
        </nav>
      </main>
    </>
  );
}
