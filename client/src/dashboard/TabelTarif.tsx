// Published tariff (F3): everyone on staff can read the formula, management and admin can change it.
import { useState, type FormEvent } from "react";
import type { Tarif } from "../../../shared/types.ts";
import { BOLEH_MEMBUAT, rincianTarif, rupiah } from "../../../shared/rumus.ts";
import { catat } from "../lib/catat.ts";
import { Isian, RingkasanGalat, Tombol } from "../ui.tsx";
import { Kartu, Kepala, Tabel, type PropHalaman } from "./bagian.tsx";

const KOMPONEN = [["hargaDasar", "Harga barang"], ["ongkosAngkut", "Ongkos angkut"], ["komisiAgen", "Komisi agen"], ["marginKoperasi", "Margin koperasi"]] as const;

/** Edit form for one product's tariff, showing the price before and after. */
function FormTarif({ t, nama, selesai }: { t: Tarif; nama: string; selesai: (pesan?: string) => void }) {
  const [f, setF] = useState(() => Object.fromEntries(KOMPONEN.map(([kunci]) => [kunci, String(t[kunci])])));
  const [galat, setGalat] = useState<{ id: string; pesan: string }[]>([]);
  const sah = (s: string) => /^\d{1,8}$/.test(s.trim());
  const baru = { ...t, ...Object.fromEntries(KOMPONEN.map(([kunci]) => [kunci, Number(f[kunci])])) } as Tarif;
  const semuaSah = KOMPONEN.every(([kunci]) => sah(f[kunci]));

  /** Validate and publish. The catalogue belongs to the whole organisation, hence kecamatan = null. */
  async function simpan(ev: FormEvent) {
    ev.preventDefault();
    const g = KOMPONEN.filter(([kunci]) => !sah(f[kunci])).map(([kunci, label]) => ({ id: `tarif-${kunci}`, pesan: `${label} harus angka bulat dalam rupiah` }));
    if (!g.length && rincianTarif(baru).perSatuan === 0) g.push({ id: "tarif-hargaDasar", pesan: "Total harga tidak boleh 0" });
    setGalat(g);
    if (g.length) return;
    await catat("tarif", { ...baru, diubahPada: new Date().toISOString() }, null);
    selesai(`Tarif ${nama} diubah menjadi ${rupiah(rincianTarif(baru).perSatuan)}.`);
  }

  return (
    <Kartu judul={`Ubah tarif ${nama}`} className="mb-6 max-w-2xl">
      <form onSubmit={simpan} noValidate>
        <RingkasanGalat galat={galat} />
        <div className="grid gap-x-4 sm:grid-cols-2">
          {KOMPONEN.map(([kunci, label]) => <Isian key={kunci} id={`tarif-${kunci}`} label={`${label} (Rp)`} inputMode="numeric" value={f[kunci]}
            onChange={(e) => setF({ ...f, [kunci]: e.target.value })} galat={galat.find((g) => g.id === `tarif-${kunci}`)?.pesan} />)}
        </div>
        <p className="mb-1">Harga per satuan: {rupiah(rincianTarif(t).perSatuan)} → <strong>{semuaSah ? rupiah(rincianTarif(baru).perSatuan) : "–"}</strong></p>
        <p className="mb-4 text-redup">Berlaku untuk transaksi baru setelah perangkat sinkron. Struk lama tidak berubah.</p>
        <div className="flex gap-3"><Tombol type="submit">Simpan tarif</Tombol><Tombol type="button" varian="kedua" onClick={() => selesai()}>Batal</Tombol></div>
      </form>
    </Kartu>
  );
}

/** Tariff table. */
export default function TabelTarif({ k, sesi }: PropHalaman) {
  const [ubah, setUbah] = useState<string>();
  const [pesan, setPesan] = useState("");
  const boleh = BOLEH_MEMBUAT.tarif.includes(sesi.pengguna.peran);
  const barang = [...k.barang.values()].filter((b) => k.tarif.has(b.id)).sort((a, b) => a.nama.localeCompare(b.nama));
  return (
    <>
      <Kepala judul="Tarif" ket="Harga per satuan = harga barang + ongkos angkut + komisi agen + margin koperasi. Rumus ini sama dengan yang dilihat warga di struk." />
      {ubah && <FormTarif key={ubah} t={k.tarif.get(ubah)!} nama={k.barang.get(ubah)!.nama} selesai={(p) => { setUbah(undefined); setPesan(p ?? ""); }} />}
      <p role="status" className="mb-2 min-h-7 font-semibold text-sukses">{pesan}</p>
      <Tabel nama="Tarif per barang" kosong="Belum ada tarif."
        kolom={[{ judul: "Barang" }, ...KOMPONEN.map(([, judul]) => ({ judul, kanan: true })), { judul: "Per satuan", kanan: true }, ...(boleh ? [{ judul: "Tindakan" }] : [])]}>
        {barang.map((b) => {
          const t = k.tarif.get(b.id)!;
          return (
            <tr key={b.id}>
              <th scope="row" className="text-left font-normal">{b.nama} <span className="text-redup">/ {b.satuan}</span></th>
              {KOMPONEN.map(([kunci]) => <td key={kunci} className="whitespace-nowrap text-right">{rupiah(t[kunci])}</td>)}
              <td className="whitespace-nowrap text-right font-bold">{rupiah(rincianTarif(t).perSatuan)}</td>
              {boleh && <td><Tombol varian="kedua" onClick={() => { setPesan(""); setUbah(b.id); }}>Ubah<span className="sr-only"> {b.nama}</span></Tombol></td>}
            </tr>
          );
        })}
      </Tabel>
    </>
  );
}
