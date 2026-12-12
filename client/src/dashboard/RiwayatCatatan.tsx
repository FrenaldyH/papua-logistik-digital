// N6 audit trail: every business record with who recorded it, and which ones were voided, by whom and why.
import { useMemo, useState } from "react";
import { Ban } from "lucide-react";
import type { Jenis } from "../../../shared/types.ts";
import DetailCatatan from "../DetailCatatan.tsx";
import { LABEL_JENIS, susunCatatan, waktu } from "../lib/catatan.ts";
import { useMulaiDariAtas } from "../lib/rute.ts";
import { Daftar, Isian, Tag, Tombol } from "../ui.tsx";
import { Kepala, Tabel, type PropHalaman } from "./bagian.tsx";

const JENIS: Jenis[] = ["transaksi", "pelunasan", "pengiriman", "penerimaan", "hitungFisik", "biayaOperasional"];
const HALAMAN = 25;

/** Filterable history -> detail with the void form. */
export default function RiwayatCatatan({ k, sesi, kecamatan, saring }: PropHalaman) {
  const [jenis, setJenis] = useState("");
  const [status, setStatus] = useState("");
  const [cari, setCari] = useState("");
  const [batas, setBatas] = useState(HALAMAN);
  const [id, setId] = useState<string>();
  useMulaiDariAtas(id);

  const semua = useMemo(() => susunCatatan(k), [k]);
  const q = cari.trim().toUpperCase();
  const tampil = semua.filter((c) => (!kecamatan || c.e.kecamatan === kecamatan) && (!jenis || c.e.jenis === jenis)
    && (!status || !!c.koreksi === (status === "batal")) && (!q || c.kode.includes(q) || c.e.petugasId.toUpperCase().includes(q)));
  const dipilih = semua.find((c) => c.e.id === id);

  if (dipilih) return (
    <div className="max-w-2xl">
      <Kepala judul="Detail catatan" ket="Catatan asli tidak pernah diubah atau dihapus.">
        <Tombol varian="kedua" onClick={() => setId(undefined)}>Kembali ke riwayat</Tombol>
      </Kepala>
      <DetailCatatan key={dipilih.e.id} c={dipilih} k={k} sesi={sesi} />
    </div>
  );
  return (
    <>
      <Kepala judul="Riwayat catatan" ket="Siapa mencatat apa dan kapan, termasuk catatan yang dibatalkan beserta alasannya." />
      <div className="flex flex-wrap gap-x-4">
        {saring}
        <Daftar id="r-jenis" label="Jenis" value={jenis} onChange={(e) => { setJenis(e.target.value); setBatas(HALAMAN); }}
          opsi={[{ nilai: "", label: "Semua jenis" }, ...JENIS.map((j) => ({ nilai: j as string, label: LABEL_JENIS[j]! }))]} />
        <Daftar id="r-status" label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setBatas(HALAMAN); }}
          opsi={[{ nilai: "", label: "Semua" }, { nilai: "aktif", label: "Berlaku" }, { nilai: "batal", label: "Dibatalkan" }]} />
        <Isian id="r-cari" label="Cari kode atau petugas" type="search" autoComplete="off" value={cari} onChange={(e) => { setCari(e.target.value); setBatas(HALAMAN); }} />
      </div>
      <Tabel nama="Riwayat catatan" kosong="Tidak ada catatan yang cocok."
        kolom={[{ judul: "Waktu" }, { judul: "Kec." }, { judul: "Catatan" }, { judul: "Isi" }, { judul: "Petugas" }, { judul: "Tindakan" }]}>
        {tampil.slice(0, batas).map((c) => (
          <tr key={c.e.id}>
            <td className="whitespace-nowrap">{waktu(c.e.dibuatPada)}</td>
            <td>{c.e.kecamatan}</td>
            <td>{LABEL_JENIS[c.e.jenis]}<span className="block whitespace-nowrap font-mono text-redup">{c.kode}</span></td>
            <td>{c.rincian}{c.koreksi && <span className="mt-1 block"><Tag nada="netral" ikon={Ban}>Dibatalkan</Tag> <span className="text-redup">{c.koreksi.data.alasan}, oleh {c.koreksi.petugasId}</span></span>}</td>
            <td className="whitespace-nowrap">{c.e.petugasId}</td>
            <td><Tombol varian="kedua" onClick={() => setId(c.e.id)}>Lihat<span className="sr-only"> {LABEL_JENIS[c.e.jenis]} {c.kode}</span></Tombol></td>
          </tr>
        ))}
      </Tabel>
      <p className="mt-3 text-redup" role="status">Menampilkan {Math.min(batas, tampil.length)} dari {tampil.length} catatan.</p>
      {batas < tampil.length && <Tombol varian="kedua" className="mt-2" onClick={() => setBatas(batas + HALAMAN)}>Tampilkan lebih banyak</Tombol>}
    </>
  );
}
