// F4 for finance: how old the unpaid bills are in each flow, and the place where finance records payments.
import { useMemo, useState } from "react";
import type { Alur, PeristiwaDari } from "../../../shared/types.ts";
import { kodeTransaksi, pertamaPer, rupiah } from "../../../shared/rumus.ts";
import { statusKirim } from "../lapangan/Pengiriman.tsx";
import { catat } from "../lib/catat.ts";
import { Daftar, Tag, Tombol } from "../ui.tsx";
import { Kartu, Kepala, Tabel, umur, type PropHalaman } from "./bagian.tsx";

const ALUR: Record<Alur, string> = { keluar: "Koperasi → agen", masuk: "Warga → koperasi" };
// Bands follow the report: 5 days is the M2 target, 14 days the baseline.
const PITA = [["0–5 hari", 0, 5], ["6–10 hari", 6, 10], ["11–14 hari", 11, 14], ["Lebih dari 14 hari", 15, Infinity]] as const;
const HALAMAN = 25;

interface Tagihan { e: PeristiwaDari<"transaksi"> | PeristiwaDari<"pengiriman">; alur: Alur; kode: string; pihak: string; jumlah: number; hari: number }

/** Ageing of unpaid bills per flow plus the list finance works through, oldest first. */
export default function UmurBayar({ k, sesi, kecamatan, saring }: PropHalaman) {
  const [alur, setAlur] = useState<Alur>("keluar");
  const [batas, setBatas] = useState(HALAMAN);
  const [yakin, setYakin] = useState<string>(); // bill waiting for a second click
  const [pesan, setPesan] = useState("");
  const boleh = sesi.pengguna.peran === "keuangan";

  const terima = useMemo(() => pertamaPer(k.penerimaan, (r) => r.data.pengirimanId), [k.penerimaan]);
  const tagihan = useMemo(() => {
    const lunas = new Set(k.pelunasan.map((p) => p.data.refId));
    const semua: Tagihan[] = [
      ...k.transaksi.map((e) => ({ e, alur: "masuk" as const, kode: kodeTransaksi(e.id), pihak: k.warga.get(e.data.wargaId)?.nomor ?? "–", jumlah: e.data.total, hari: umur(e.dibuatPada) })),
      ...k.pengiriman.map((e) => ({ e, alur: "keluar" as const, kode: e.data.kode, pihak: e.petugasId, jumlah: e.data.komisi, hari: umur(e.dibuatPada) })),
    ];
    return semua.filter((t) => !lunas.has(t.e.id) && (!kecamatan || t.e.kecamatan === kecamatan))
      .sort((a, b) => a.e.dibuatPada.localeCompare(b.e.dibuatPada));
  }, [k, kecamatan]);

  const pita = (a: Alur) => PITA.map(([label, dari, sampai]) => {
    const xs = tagihan.filter((t) => t.alur === a && t.hari >= dari && t.hari <= sampai);
    return { label, n: xs.length, jumlah: xs.reduce((s, t) => s + t.jumlah, 0) };
  });
  const perAlur = { keluar: pita("keluar"), masuk: pita("masuk") };
  const maks = Math.max(1, ...perAlur.keluar.map((p) => p.n), ...perAlur.masuk.map((p) => p.n)); // one scale for both cards
  const tampil = tagihan.filter((t) => t.alur === alur);

  /** Record a payment. The bill leaves the list as soon as the event is stored. */
  async function bayar(t: Tagihan) {
    setYakin(undefined);
    await catat("pelunasan", { refId: t.e.id, alur: t.alur, jumlah: t.jumlah }, t.e.kecamatan);
    setPesan(`${t.kode} ditandai dibayar, ${rupiah(t.jumlah)}.`);
  }

  return (
    <>
      <Kepala judul="Pembayaran belum lunas" ket="Umur dihitung sejak transaksi atau pengiriman dicatat. Target lunas ≤5 hari.">{saring}</Kepala>
      <div className="mb-8 grid gap-4 xl:grid-cols-2">
        {(["keluar", "masuk"] as const).map((a) => (
          <Kartu key={a} judul={ALUR[a]}>
            <table data-alur={a} className="w-full text-base tabular-nums [&_td]:py-1.5 [&_th]:py-1.5">
              <caption className="sr-only">Umur tagihan {ALUR[a]}</caption>
              <thead><tr className="text-redup"><th scope="col" className="text-left font-normal">Umur</th><th scope="col"><span className="sr-only">Perbandingan jumlah</span></th>
                <th scope="col" className="text-right font-normal">Tagihan</th><th scope="col" className="text-right font-normal">Nilai</th></tr></thead>
              <tbody>
                {perAlur[a].map((p) => (
                  <tr key={p.label}>
                    <th scope="row" className="whitespace-nowrap pr-3 text-left font-normal">{p.label}</th>
                    <td className="w-full"><span aria-hidden className="block h-4 rounded-r bg-utama" style={{ width: `${(p.n / maks) * 100}%` }} /></td>
                    <td className="pl-3 text-right">{p.n}</td>
                    <td className="whitespace-nowrap pl-3 text-right">{rupiah(p.jumlah)}</td>
                  </tr>
                ))}
                <tr className="border-t border-garis font-bold"><th scope="row" className="text-left">Total</th><td />
                  <td className="text-right">{perAlur[a].reduce((s, p) => s + p.n, 0)}</td>
                  <td className="whitespace-nowrap pl-3 text-right">{rupiah(perAlur[a].reduce((s, p) => s + p.jumlah, 0))}</td></tr>
              </tbody>
            </table>
          </Kartu>
        ))}
      </div>

      <div className="max-w-xs"><Daftar id="alur" label="Tagihan" value={alur} opsi={(["keluar", "masuk"] as const).map((a) => ({ nilai: a, label: ALUR[a] }))}
        onChange={(e) => { setAlur(e.target.value as Alur); setBatas(HALAMAN); setYakin(undefined); }} /></div>
      <p role="status" className="mb-2 min-h-7 font-semibold text-sukses">{pesan}</p>
      <Tabel nama={`Tagihan belum lunas ${ALUR[alur]}`} kosong="Semua tagihan sudah lunas."
        kolom={[{ judul: "Kode" }, { judul: "Kec." }, { judul: alur === "keluar" ? "Agen" : "No. anggota" }, { judul: "Umur" },
          ...(alur === "keluar" ? [{ judul: "Pengiriman" }] : []), { judul: "Jumlah", kanan: true }, ...(boleh ? [{ judul: "Tindakan" }] : [])]}>
        {tampil.slice(0, batas).map((t) => {
          const s = t.e.jenis === "pengiriman" ? statusKirim(t.e, terima.get(t.e.id)) : null;
          return (
            <tr key={t.e.id}>
              <td className="whitespace-nowrap font-mono">{t.kode}</td>
              <td>{t.e.kecamatan}</td>
              <td>{t.pihak}</td>
              <td><Tag nada={t.hari > 5 ? "waspada" : "info"} className="whitespace-nowrap">{t.hari} hari</Tag></td>
              {s && <td><Tag nada={s.nada} className="whitespace-nowrap">{s.teks}</Tag></td>}
              <td className="whitespace-nowrap text-right">{rupiah(t.jumlah)}</td>
              {boleh && <td className="whitespace-nowrap">{yakin === t.e.id
                ? <><Tombol onClick={() => bayar(t)}>Ya, sudah dibayar</Tombol> <Tombol varian="kedua" onClick={() => setYakin(undefined)}>Batal</Tombol></>
                : <Tombol varian="kedua" onClick={() => { setPesan(""); setYakin(t.e.id); }}>Tandai dibayar<span className="sr-only"> {t.kode}</span></Tombol>}</td>}
            </tr>
          );
        })}
      </Tabel>
      <p className="mt-3 text-redup">Menampilkan {Math.min(batas, tampil.length)} dari {tampil.length} tagihan, paling lama di atas.</p>
      {batas < tampil.length && <Tombol varian="kedua" className="mt-2" onClick={() => setBatas(batas + HALAMAN)}>Tampilkan lebih banyak</Tombol>}
    </>
  );
}
