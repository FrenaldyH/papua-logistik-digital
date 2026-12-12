// F2/F3 transaction in three steps (N3: at most five): pick resident -> pick goods and quantities ->
// check the transparent tariff breakdown and save. Then a receipt with the transaction QR (ADR-5).
import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, ScanLine, Search, ShoppingBasket } from "lucide-react";
import type { BarisTransaksi, Peristiwa, Sesi, Warga } from "../../../shared/types.ts";
import { barisTransaksi, kodeTransaksi, rupiah } from "../../../shared/rumus.ts";
import { catat } from "../lib/catat.ts";
import { useKeadaan } from "../lib/keadaan.ts";
import { KodeQR, PindaiQR } from "../lib/qr.tsx";
import { pindah, useMulaiDariAtas } from "../lib/rute.ts";
import { BilahAtas, DaftarPeriksa, PanelSelesai, Pilihan, RingkasanGalat, Tag, Tombol } from "../ui.tsx";
import { IkonBarang } from "./barang.tsx";

type Langkah = "warga" | "barang" | "periksa" | "selesai";
const URUTAN: Langkah[] = ["warga", "barang", "periksa"];
const KOMPONEN = [
  ["hargaDasar", "Harga barang"],
  ["ongkosAngkut", "Ongkos angkut (pesawat perintis)"],
  ["komisiAgen", "Komisi agen"],
  ["marginKoperasi", "Margin koperasi"],
] as const;

/** Transaction wizard. `wargaIdAwal` skips step 1 (coming from registration). */
export default function Transaksi({ sesi, wargaIdAwal }: { sesi: Sesi; wargaIdAwal?: string }) {
  const k = useKeadaan();
  const kec = sesi.pengguna.kecamatan!;
  const wargaAwal = wargaIdAwal ? k.warga.get(wargaIdAwal) : undefined;
  const [langkah, setLangkah] = useState<Langkah>(wargaAwal ? "barang" : "warga");
  const [warga, setWarga] = useState<Warga | undefined>(wargaAwal);
  const [cari, setCari] = useState("");
  const [pindai, setPindai] = useState(false);
  const [jumlah, setJumlah] = useState<Record<string, number>>({});
  const [mandiri, setMandiri] = useState<"ya" | "tidak">();
  const [galat, setGalat] = useState<{ id?: string; pesan: string }[]>([]);
  const [tersimpan, setTersimpan] = useState<Peristiwa>();
  useMulaiDariAtas(langkah);

  // Local data loads asynchronously: once the pre-selected resident appears, skip step 1.
  useEffect(() => {
    if (wargaAwal && !warga) { setWarga(wargaAwal); setLangkah("barang"); }
  }, [wargaAwal, warga]);

  // Residents of this district matching the search (name or member number).
  const hasilCari = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return [...k.warga.values()]
      .filter((w) => w.kecamatan === kec && (!q || w.nama.toLowerCase().includes(q) || w.nomor.toLowerCase().includes(q)))
      .sort((a, b) => a.nama.localeCompare(b.nama)).slice(0, 20);
  }, [k.warga, kec, cari]);

  // Catalogue items that have a published tariff.
  const katalog = useMemo(() => [...k.barang.values()].filter((b) => k.tarif.has(b.id)).sort((a, b) => a.nama.localeCompare(b.nama)), [k.barang, k.tarif]);
  const baris: BarisTransaksi[] = katalog.filter((b) => (jumlah[b.id] ?? 0) > 0).map((b) => barisTransaksi(b.id, jumlah[b.id], k.tarif.get(b.id)!));
  const total = baris.reduce((s, b) => s + b.subtotal, 0);

  /** Choose a resident and move on. */
  function pilihWarga(w: Warga) {
    setWarga(w); setGalat([]); setPindai(false); setLangkah("barang");
  }

  /** Resolve a scanned or typed member number. */
  function hasilPindai(teks: string) {
    const w = [...k.warga.values()].find((x) => x.nomor.toUpperCase() === teks.toUpperCase() && x.kecamatan === kec);
    if (w) pilihWarga(w);
    else { setPindai(false); setGalat([{ pesan: `Kartu ${teks} tidak ditemukan di Kecamatan ${kec}` }]); }
  }

  /** Change the quantity of a product, never below zero. */
  const ubahJumlah = (id: string, d: number) => setJumlah((j) => ({ ...j, [id]: Math.max(0, Math.min(999, (j[id] ?? 0) + d)) }));

  /** Back one step, or home. */
  function kembali() {
    setGalat([]);
    const i = URUTAN.indexOf(langkah);
    if (langkah === "selesai" || i <= 0 || (i === 1 && wargaAwal)) pindah("/");
    else setLangkah(URUTAN[i - 1]);
  }

  /** Validate and record the transaction. */
  async function simpan() {
    if (!mandiri) return setGalat([{ id: "mandiri", pesan: "Pilih siapa yang mengisi transaksi ini" }]);
    const e = await catat("transaksi", { wargaId: warga!.id, baris, total, mandiri: mandiri === "ya" });
    setTersimpan(e);
    setGalat([]); // drop the earlier "who filled" error so it does not show on the receipt
    setLangkah("selesai");
  }

  /** Start a fresh transaction. */
  function ulang() {
    setWarga(undefined); setJumlah({}); setMandiri(undefined); setTersimpan(undefined); setCari(""); setLangkah("warga");
    pindah("/transaksi"); // drop a pre-selected resident from the route
  }

  const namaBarang = (id: string) => k.barang.get(id);
  return (
    <>
      <BilahAtas judul="Transaksi Baru" kembali={kembali} />
      <main className="mx-auto max-w-md p-4 pb-28">
        {langkah !== "selesai" && <p className="mb-1 text-redup">Langkah {URUTAN.indexOf(langkah) + 1} dari {URUTAN.length}</p>}
        <RingkasanGalat galat={galat} />

        {langkah === "warga" && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Untuk warga siapa?</h2>
            {pindai ? <PindaiQR onHasil={hasilPindai} labelManual="Nomor kartu anggota" /> : (
              <>
                <Tombol varian="kedua" className="mb-4 w-full" onClick={() => setPindai(true)}><ScanLine aria-hidden /> Pindai kartu anggota</Tombol>
                <label htmlFor="cari" className="block text-lg font-semibold">Atau cari nama / nomor</label>
                <div className="relative mb-3 mt-1">
                  <Search aria-hidden className="absolute left-3 top-3.5 text-redup" />
                  <input id="cari" type="search" value={cari} onChange={(e) => setCari(e.target.value)} autoComplete="off"
                    className="block min-h-12 w-full rounded-lg border-2 border-teks bg-kartu pl-11 pr-3 text-lg" />
                </div>
                <ul aria-label="Daftar warga" className="divide-y divide-garis rounded-lg border border-garis bg-kartu">
                  {hasilCari.map((w) => (
                    <li key={w.id}>
                      <button onClick={() => pilihWarga(w)} className="flex min-h-14 w-full items-center justify-between px-3 py-2 text-left hover:bg-latar">
                        <span><span className="block text-lg font-semibold">{w.nama}</span><span className="text-redup">Kampung {w.kampung}</span></span>
                        <span className="font-mono text-redup">{w.nomor}</span>
                      </button>
                    </li>
                  ))}
                  {!hasilCari.length && <li className="p-3 text-redup">{k.siap ? "Tidak ada warga yang cocok. Daftarkan dulu lewat menu Daftar Warga." : "Memuat…"}</li>}
                </ul>
              </>
            )}
          </>
        )}

        {langkah === "barang" && warga && (
          <>
            <h2 className="text-2xl font-bold">Barang apa saja?</h2>
            <p className="mb-4 text-redup">Untuk {warga.nama} ({warga.nomor}). Ketuk + untuk menambah.</p>
            <ul className="space-y-2">
              {katalog.map((b) => {
                const n = jumlah[b.id] ?? 0;
                const t = k.tarif.get(b.id)!;
                return (
                  <li key={b.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border-2 bg-kartu p-2 ${n ? "border-utama" : "border-garis"}`}>
                    <IkonBarang ikon={b.ikon} />
                    <span className="flex-1">
                      <span className="block text-lg font-semibold leading-tight">{b.nama}</span>
                      <span className="text-redup">{rupiah(barisTransaksi(b.id, 1, t).tarif.perSatuan)} / {b.satuan}</span>
                    </span>
                    <span className="ml-auto flex items-center gap-1">{/* wraps below the name on narrow phones */}
                      <button onClick={() => ubahJumlah(b.id, -1)} disabled={!n} aria-label={`Kurangi ${b.nama}`}
                        className="grid size-12 place-items-center rounded-lg border-2 border-garis disabled:opacity-40"><Minus aria-hidden /></button>
                      <output aria-label={`Jumlah ${b.nama}`} className="w-9 text-center text-xl font-bold">{n}</output>
                      <button onClick={() => ubahJumlah(b.id, 1)} aria-label={`Tambah ${b.nama}`}
                        className="grid size-12 place-items-center rounded-lg bg-utama text-white"><Plus aria-hidden /></button>
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="fixed inset-x-0 bottom-0 border-t border-garis bg-kartu p-3">
              <div className="mx-auto flex max-w-md items-center gap-3">
                <span className="flex-1"><span className="block text-redup">Total</span><span className="text-xl font-bold">{rupiah(total)}</span></span>
                <Tombol onClick={() => baris.length ? (setGalat([]), setLangkah("periksa")) : setGalat([{ pesan: "Pilih paling sedikit satu barang" }])}>
                  Lanjut
                </Tombol>
              </div>
            </div>
          </>
        )}

        {langkah === "periksa" && warga && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Periksa transaksi</h2>
            <DaftarPeriksa baris={[
              { label: "Warga", nilai: `${warga.nama} (${warga.nomor})`, ubah: wargaAwal ? undefined : () => setLangkah("warga") },
              { label: "Barang", ubah: () => setLangkah("barang"), nilai: (
                <ul>{baris.map((b) => <li key={b.barangId}>{namaBarang(b.barangId)?.nama} × {b.jumlah} {namaBarang(b.barangId)?.satuan} = {rupiah(b.subtotal)}</li>)}</ul>
              ) },
            ]} />
            <h3 className="mb-2 text-xl font-bold">Rincian harga</h3>
            <table className="mb-6 w-full rounded-lg bg-kartu text-lg">
              <caption className="sr-only">Rincian tarif transaksi</caption>
              <tbody className="divide-y divide-garis">
                {KOMPONEN.map(([kunci, label]) => (
                  <tr key={kunci}>
                    <th scope="row" className="py-2 text-left font-normal">{label}</th>
                    <td className="py-2 text-right">{rupiah(baris.reduce((s, b) => s + b.tarif[kunci] * b.jumlah, 0))}</td>
                  </tr>
                ))}
                <tr><th scope="row" className="py-2 text-left font-bold">Total</th><td className="py-2 text-right font-bold">{rupiah(total)}</td></tr>
              </tbody>
            </table>
            <Pilihan id="mandiri" legend="Siapa yang mengisi transaksi ini?" nilai={mandiri} onChange={setMandiri}
              opsi={[{ nilai: "ya", label: "Warga sendiri" }, { nilai: "tidak", label: "Dibantu petugas", ket: "Kader atau agen yang mengisi" }]}
              galat={galat.find((g) => g.id === "mandiri")?.pesan} />
            <Tombol onClick={simpan} className="w-full"><ShoppingBasket aria-hidden /> Simpan transaksi</Tombol>
          </>
        )}

        {langkah === "selesai" && tersimpan?.jenis === "transaksi" && warga && (
          <>
            <PanelSelesai judul="Transaksi tercatat">{warga.nama} · {rupiah(tersimpan.data.total)}</PanelSelesai>
            <section aria-label="Struk" className="mb-6 flex flex-col items-center rounded-xl border-2 border-garis bg-kartu p-4">
              <KodeQR teks={kodeTransaksi(tersimpan.id)} label={`Kode QR transaksi ${kodeTransaksi(tersimpan.id)}`} ukuran={180} />
              <p className="mt-1 font-mono text-xl font-bold tracking-wider">{kodeTransaksi(tersimpan.id)}</p>
              <Tag nada="waspada" className="mt-3">Belum lunas</Tag>
            </section>
            <div className="grid gap-3">
              <Tombol onClick={ulang}>Transaksi baru</Tombol>
              <Tombol varian="kedua" onClick={() => pindah("/")}>Ke beranda</Tombol>
            </div>
          </>
        )}
      </main>
    </>
  );
}
