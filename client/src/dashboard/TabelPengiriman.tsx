// Shipment table: status tag plus travel progress against the promised arrival date (F5).
import { useMemo, useState } from "react";
import { PackageCheck } from "lucide-react";
import { pertamaPer, tanggalWIT } from "../../../shared/rumus.ts";
import { hariIniWIT, statusKirim } from "../lapangan/Pengiriman.tsx";
import { pindah } from "../lib/rute.ts";
import { Daftar, Tag, Tombol } from "../ui.tsx";
import { Kepala, Lintasan, Tabel, selisihHari, tanggal, type PropHalaman } from "./bagian.tsx";

type Saring = "semua" | "jalan" | "lewat" | "terlambat" | "mutu" | "baik";
const LABEL: Record<Saring, string> = {
  semua: "Semua", jalan: "Dalam perjalanan", lewat: "Lewat jadwal, belum tiba", terlambat: "Diterima terlambat",
  mutu: "Diterima rusak/kurang", baik: "Diterima tepat waktu",
};
const HALAMAN = 25;

/** Shipments of the filtered district(s), newest first. */
export default function TabelPengiriman({ k, sesi, kecamatan, saring }: PropHalaman) {
  const [pilih, setPilih] = useState<Saring>("semua");
  const [batas, setBatas] = useState(HALAMAN);

  const baris = useMemo(() => {
    const terima = pertamaPer(k.penerimaan, (r) => r.data.pengirimanId);
    const hariIni = hariIniWIT();
    return k.pengiriman.filter((p) => !kecamatan || p.kecamatan === kecamatan)
      .sort((a, b) => b.dibuatPada.localeCompare(a.dibuatPada))
      .map((p) => {
        const r = terima.get(p.id);
        const status = statusKirim(p, r);
        const dikirim = tanggalWIT(p.dibuatPada);
        const total = Math.max(1, selisihHari(dikirim, p.data.jadwalTiba));
        const jalan = selisihHari(dikirim, hariIni);
        const telat = selisihHari(p.data.jadwalTiba, r ? tanggalWIT(r.dibuatPada) : hariIni);
        const jenis: Saring = !r ? (telat > 0 ? "lewat" : "jalan") : r.data.mutu !== "baik" ? "mutu" : telat > 0 ? "terlambat" : "baik";
        const teks = r ? `Tiba ${tanggal(tanggalWIT(r.dibuatPada))}` : telat > 0 ? `Terlambat ${telat} hari` : `Hari ke-${jalan} dari ${total}`;
        return { p, r, status, jenis, dikirim, teks, persen: r || telat > 0 ? 100 : (jalan / total) * 100 };
      });
  }, [k, kecamatan]);
  const tampil = baris.filter((b) => pilih === "semua" || b.jenis === pilih);

  return (
    <>
      <Kepala judul="Pengiriman" ket="Keterlambatan dinilai memakai tanggal WIT, sama dengan indikator M3.">
        {sesi.pengguna.peran === "logistik" && <Tombol onClick={() => pindah("/terima")}><PackageCheck aria-hidden /> Konfirmasi penerimaan</Tombol>}
      </Kepala>
      <div className="flex flex-wrap gap-4">
        {saring}
        <Daftar id="status-kirim" label="Status" value={pilih} onChange={(e) => { setPilih(e.target.value as Saring); setBatas(HALAMAN); }}
          opsi={(Object.keys(LABEL) as Saring[]).map((s) => ({ nilai: s, label: `${LABEL[s]} (${baris.filter((b) => s === "semua" || b.jenis === s).length})` }))} />
      </div>
      <Tabel nama="Daftar pengiriman" kosong="Tidak ada pengiriman yang cocok."
        kolom={[{ judul: "Kode" }, { judul: "Toko" }, { judul: "Dikirim" }, { judul: "Jadwal tiba" }, { judul: "Status" }]}>
        {tampil.slice(0, batas).map((b) => (
          <tr key={b.p.id}>
            <td className="whitespace-nowrap font-mono">{b.p.data.kode}</td>
            <td className="whitespace-nowrap">{k.toko.get(b.p.data.tokoId)?.nama ?? "Toko"}<span className="block text-redup">Kecamatan {b.p.kecamatan}</span></td>
            <td className="whitespace-nowrap">{tanggal(b.dikirim)}</td>
            <td className="whitespace-nowrap">{tanggal(b.p.data.jadwalTiba)}</td>
            <td>
              <Tag nada={b.status.nada} className="mb-2 whitespace-nowrap">{b.status.teks}</Tag>
              <Lintasan persen={b.persen} nada={b.status.nada} label={`Perjalanan ${b.p.data.kode}`} />
              <span className="text-redup">{b.teks}{b.r?.data.catatan && `. ${b.r.data.catatan}`}</span>
            </td>
          </tr>
        ))}
      </Tabel>
      <p className="mt-3 text-redup" role="status">Menampilkan {Math.min(batas, tampil.length)} dari {tampil.length} pengiriman.</p>
      {batas < tampil.length && <Tombol varian="kedua" className="mt-2" onClick={() => setBatas(batas + HALAMAN)}>Tampilkan lebih banyak</Tombol>}
    </>
  );
}
