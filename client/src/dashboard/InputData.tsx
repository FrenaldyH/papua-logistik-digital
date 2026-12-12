// Sources of M1 (sampled physical counts) and M5 (monthly operating cost), entered by logistics and finance.
import { useState, type FormEvent } from "react";
import type { Kecamatan } from "../../../shared/types.ts";
import { KECAMATAN } from "../../../shared/types.ts";
import { BOLEH_MEMBUAT, rupiah, tanggalWIT } from "../../../shared/rumus.ts";
import { hariIniWIT } from "../lapangan/Pengiriman.tsx";
import { catat } from "../lib/catat.ts";
import { Daftar, Isian, RingkasanGalat, Tombol } from "../ui.tsx";
import { Kartu, Kepala, Tabel, angka, tanggal, type PropHalaman } from "./bagian.tsx";

type Galat = { id: string; pesan: string }[];
const OPSI_KEC = [{ nilai: "", label: "Pilih kecamatan" }, ...KECAMATAN.map((x) => ({ nilai: x as string, label: `Kecamatan ${x}` }))];
const pesanUntuk = (g: Galat, id: string) => g.find((x) => x.id === id)?.pesan;

/** M1: one sampled count. Shows the difference before saving so typing errors stand out. */
function FormHitungFisik({ k }: Pick<PropHalaman, "k">) {
  const KOSONG = { kec: "", barangId: "", lokasi: "", catatan: "", fisik: "" };
  const [f, setF] = useState(KOSONG);
  const [galat, setGalat] = useState<Galat>([]);
  const [pesan, setPesan] = useState("");
  const isi = (kunci: keyof typeof KOSONG) => (e: { target: { value: string } }) => { setPesan(""); setF({ ...f, [kunci]: e.target.value }); };
  const bulat = (s: string) => /^\d{1,7}$/.test(s.trim());
  const c = Number(f.catatan), n = Number(f.fisik);

  /** Validate and record the count. */
  async function simpan(ev: FormEvent) {
    ev.preventDefault();
    const g: Galat = [];
    if (!f.kec) g.push({ id: "hf-kec", pesan: "Pilih kecamatan tempat menghitung" });
    if (!f.barangId) g.push({ id: "hf-barang", pesan: "Pilih barang yang dihitung" });
    if (!f.lokasi.trim()) g.push({ id: "hf-lokasi", pesan: "Isi lokasi gudang atau toko" });
    if (!bulat(f.catatan)) g.push({ id: "hf-catatan", pesan: "Jumlah di catatan harus angka bulat" });
    if (!bulat(f.fisik)) g.push({ id: "hf-fisik", pesan: "Jumlah hasil hitung harus angka bulat" });
    setGalat(g);
    if (g.length) return;
    await catat("hitungFisik", { barangId: f.barangId, lokasi: f.lokasi.trim(), catatanSistem: c, fisik: n }, f.kec as Kecamatan);
    setF({ ...KOSONG, kec: f.kec, lokasi: f.lokasi }); // the next count is usually in the same place
    setPesan("Hitung fisik tersimpan.");
  }

  const terakhir = [...k.hitungFisik].sort((a, b) => b.dibuatPada.localeCompare(a.dibuatPada)).slice(0, 6);
  return (
    <Kartu judul="Hitung fisik stok (M1)">
      <form onSubmit={simpan} noValidate aria-label="Hitung fisik">
        <RingkasanGalat galat={galat} />
        <Daftar id="hf-kec" label="Kecamatan" value={f.kec} onChange={isi("kec")} opsi={OPSI_KEC} galat={pesanUntuk(galat, "hf-kec")} />
        <Daftar id="hf-barang" label="Barang" value={f.barangId} onChange={isi("barangId")} galat={pesanUntuk(galat, "hf-barang")}
          opsi={[{ nilai: "", label: "Pilih barang" }, ...[...k.barang.values()].map((b) => ({ nilai: b.id, label: `${b.nama} (${b.satuan})` }))]} />
        <Isian id="hf-lokasi" label="Lokasi" petunjuk="Contoh: Gudang Kecamatan A" maxLength={200} value={f.lokasi} onChange={isi("lokasi")} galat={pesanUntuk(galat, "hf-lokasi")} />
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Isian id="hf-catatan" label="Jumlah di catatan" inputMode="numeric" value={f.catatan} onChange={isi("catatan")} galat={pesanUntuk(galat, "hf-catatan")} />
          <Isian id="hf-fisik" label="Jumlah hasil hitung" inputMode="numeric" value={f.fisik} onChange={isi("fisik")} galat={pesanUntuk(galat, "hf-fisik")} />
        </div>
        {bulat(f.catatan) && bulat(f.fisik) && <p className="mb-4">{n > 0
          ? <>Selisih <strong>{angka(Math.round((Math.abs(c - n) / n) * 1000) / 10)}%</strong></>
          : "Hasil hitung 0 tetap dicatat, tetapi tidak masuk M1 karena persentasenya tidak bisa dihitung."}</p>}
        <Tombol type="submit">Simpan hitung fisik</Tombol>
        <p role="status" className="mt-2 min-h-7 font-semibold text-sukses">{pesan}</p>
      </form>
      <Tabel nama="Hitung fisik terakhir" kosong="Belum ada hitung fisik."
        kolom={[{ judul: "Tanggal" }, { judul: "Kec." }, { judul: "Barang" }, { judul: "Catatan", kanan: true }, { judul: "Fisik", kanan: true }]}>
        {terakhir.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{tanggal(tanggalWIT(e.dibuatPada))}</td><td>{e.kecamatan}</td>
          <td>{k.barang.get(e.data.barangId)?.nama ?? e.data.barangId}</td><td className="text-right">{angka(e.data.catatanSistem)}</td><td className="text-right">{angka(e.data.fisik)}</td></tr>)}
      </Tabel>
    </Kartu>
  );
}

/** M5: operating cost of one month. Several entries for a month add up, so the current total is shown. */
function FormBiaya({ k }: Pick<PropHalaman, "k">) {
  const bulanIni = hariIniWIT().slice(0, 7);
  const [f, setF] = useState({ kec: "", bulan: bulanIni, jumlah: "" });
  const [galat, setGalat] = useState<Galat>([]);
  const [pesan, setPesan] = useState("");
  const isi = (kunci: keyof typeof f) => (e: { target: { value: string } }) => { setPesan(""); setF({ ...f, [kunci]: e.target.value }); };
  const sudah = k.biayaOperasional.filter((e) => e.kecamatan === f.kec && e.data.bulan === f.bulan).reduce((s, e) => s + e.data.jumlah, 0);
  const jumlah = Number(f.jumlah.replace(/\./g, "")); // accept "1.500.000"

  /** Validate and record the cost. */
  async function simpan(ev: FormEvent) {
    ev.preventDefault();
    const g: Galat = [];
    if (!f.kec) g.push({ id: "bo-kec", pesan: "Pilih kecamatan" });
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(f.bulan) || f.bulan > bulanIni) g.push({ id: "bo-bulan", pesan: "Isi bulan yang sudah berjalan, contoh 2026-11" });
    if (!/^\d{1,3}(\.?\d{3})*$|^\d+$/.test(f.jumlah.trim()) || !(jumlah > 0) || jumlah > 1e12) g.push({ id: "bo-jumlah", pesan: "Jumlah biaya harus angka lebih dari 0" });
    setGalat(g);
    if (g.length) return;
    await catat("biayaOperasional", { bulan: f.bulan, jumlah }, f.kec as Kecamatan);
    setF({ ...f, jumlah: "" });
    setPesan(`Biaya ${rupiah(jumlah)} tersimpan.`);
  }

  const terakhir = [...k.biayaOperasional].sort((a, b) => b.data.bulan.localeCompare(a.data.bulan) || b.dibuatPada.localeCompare(a.dibuatPada)).slice(0, 6);
  return (
    <Kartu judul="Biaya operasional bulanan (M5)">
      <form onSubmit={simpan} noValidate aria-label="Biaya operasional">
        <RingkasanGalat galat={galat} />
        <Daftar id="bo-kec" label="Kecamatan" value={f.kec} onChange={isi("kec")} opsi={OPSI_KEC} galat={pesanUntuk(galat, "bo-kec")} />
        <Isian id="bo-bulan" type="month" label="Bulan" max={bulanIni} placeholder="2026-11" value={f.bulan} onChange={isi("bulan")} galat={pesanUntuk(galat, "bo-bulan")} />
        <Isian id="bo-jumlah" label="Jumlah biaya (Rp)" petunjuk="Angkutan, kuota data, honor kader, perawatan node" inputMode="numeric" value={f.jumlah} onChange={isi("jumlah")} galat={pesanUntuk(galat, "bo-jumlah")} />
        {sudah > 0 && <p className="mb-4">Sudah tercatat {rupiah(sudah)} untuk bulan ini. Biaya baru akan <strong>ditambahkan</strong>.</p>}
        <Tombol type="submit">Simpan biaya</Tombol>
        <p role="status" className="mt-2 min-h-7 font-semibold text-sukses">{pesan}</p>
      </form>
      <Tabel nama="Biaya terakhir" kosong="Belum ada biaya." kolom={[{ judul: "Bulan" }, { judul: "Kec." }, { judul: "Jumlah", kanan: true }]}>
        {terakhir.map((e) => <tr key={e.id}><td>{e.data.bulan}</td><td>{e.kecamatan}</td><td className="text-right">{rupiah(e.data.jumlah)}</td></tr>)}
      </Tabel>
    </Kartu>
  );
}

/** Page with the forms this role may submit. */
export default function InputData({ k, sesi }: PropHalaman) {
  const peran = sesi.pengguna.peran;
  return (
    <>
      <Kepala judul="Input data" ket="Dua indikator butuh data yang tidak datang dari aplikasi lapangan." />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {BOLEH_MEMBUAT.hitungFisik.includes(peran) && <FormHitungFisik k={k} />}
        {BOLEH_MEMBUAT.biayaOperasional.includes(peran) && <FormBiaya k={k} />}
      </div>
    </>
  );
}
