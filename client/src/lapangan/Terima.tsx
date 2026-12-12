// F5 arrival confirmation by the village shop: scan (or pick) the shipment label, see whether it is on time,
// record the condition. Feeds M3 (late or not in good condition).
import { useMemo, useState } from "react";
import { PackageCheck, ScanLine } from "lucide-react";
import type { Mutu, PeristiwaDari, Sesi } from "../../../shared/types.ts";
import { pertamaPer } from "../../../shared/rumus.ts";
import { catat } from "../lib/catat.ts";
import { useKeadaan } from "../lib/keadaan.ts";
import { PindaiQR } from "../lib/qr.tsx";
import { pindah, useMulaiDariAtas } from "../lib/rute.ts";
import { BilahAtas, DaftarPeriksa, PanelSelesai, Pilihan, RingkasanGalat, Tag, Tombol, cx } from "../ui.tsx";
import { hariIniWIT, statusKirim } from "./Pengiriman.tsx";

type Kirim = PeristiwaDari<"pengiriman">;

/** Receive screen: find shipment -> check and record condition -> done. */
export default function Terima({ sesi }: { sesi: Sesi }) {
  const k = useKeadaan();
  const kec = sesi.pengguna.kecamatan;
  const [dipilih, setDipilih] = useState<Kirim>();
  const [pindai, setPindai] = useState(false);
  const [mutu, setMutu] = useState<Mutu>();
  const [catatan, setCatatan] = useState("");
  const [galat, setGalat] = useState<{ id?: string; pesan: string }[]>([]);
  const [tersimpan, setTersimpan] = useState<PeristiwaDari<"penerimaan">>();
  useMulaiDariAtas(tersimpan ?? dipilih);

  const diterima = useMemo(() => pertamaPer(k.penerimaan, (r) => r.data.pengirimanId), [k.penerimaan]);
  // Shipments of this district still waiting, earliest due date first.
  const menunggu = useMemo(() => k.pengiriman
    .filter((p) => (!kec || p.kecamatan === kec) && !diterima.has(p.id))
    .sort((a, b) => a.data.jadwalTiba.localeCompare(b.data.jadwalTiba)), [k.pengiriman, kec, diterima]);

  /** Open a shipment, refusing unknown or already received ones. */
  function buka(p: Kirim | undefined, kode: string) {
    setPindai(false);
    if (!p) return setGalat([{ pesan: `Pengiriman ${kode} tidak ditemukan. Periksa kode di label.` }]);
    const r = diterima.get(p.id);
    if (r) return setGalat([{ pesan: `Pengiriman ${kode} sudah diterima pada ${new Date(r.dibuatPada).toLocaleDateString("id-ID", { dateStyle: "medium" })}` }]);
    setGalat([]); setMutu(undefined); setCatatan(""); setDipilih(p);
  }

  /** Validate and record the receipt. */
  async function simpan() {
    const g: { id?: string; pesan: string }[] = [];
    if (!mutu) g.push({ id: "mutu", pesan: "Pilih keadaan barang" });
    else if (mutu !== "baik" && !catatan.trim()) g.push({ id: "catatan", pesan: "Tulis apa yang rusak atau kurang" });
    setGalat(g);
    if (g.length) return;
    const e = await catat("penerimaan", { pengirimanId: dipilih!.id, mutu: mutu!, ...(mutu !== "baik" ? { catatan: catatan.trim() } : {}) },
      dipilih!.kecamatan); // logistics staff have no district of their own
    setTersimpan(e as PeristiwaDari<"penerimaan">);
  }

  /** Back to the list, or home. */
  function kembali() {
    setGalat([]);
    if (dipilih) { setDipilih(undefined); setTersimpan(undefined); } else pindah("/");
  }

  const toko = dipilih && k.toko.get(dipilih.data.tokoId);
  const terlambat = dipilih && hariIniWIT() > dipilih.data.jadwalTiba;
  const galatCatatan = galat.find((g) => g.id === "catatan")?.pesan;
  return (
    <>
      <BilahAtas judul="Terima Barang" kembali={kembali} />
      <main className="mx-auto max-w-md p-4">
        <RingkasanGalat galat={galat} />

        {!dipilih && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Pengiriman mana yang tiba?</h2>
            {pindai
              ? <PindaiQR onHasil={(kode) => buka(k.pengiriman.find((p) => p.data.kode.toUpperCase() === kode.toUpperCase()), kode)} labelManual="Kode pengiriman (KRM-…)" />
              : <Tombol className="mb-5 w-full" onClick={() => setPindai(true)}><ScanLine aria-hidden /> Pindai label</Tombol>}
            <h3 className="mb-2 mt-2 text-xl font-bold">Menunggu diterima ({menunggu.length})</h3>
            <ul aria-label="Pengiriman menunggu" className="divide-y divide-garis rounded-lg border border-garis bg-kartu">
              {menunggu.map((p) => {
                const s = statusKirim(p, undefined);
                return (
                  <li key={p.id}>
                    <button onClick={() => buka(p, p.data.kode)} className="flex min-h-14 w-full flex-col gap-1 px-3 py-2 text-left hover:bg-latar">
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="font-mono font-semibold">{p.data.kode}</span>
                        <Tag nada={s.nada}>{s.teks}</Tag>
                      </span>
                      <span className="text-redup">{k.toko.get(p.data.tokoId)?.nama ?? "Toko"} · tiba {p.data.jadwalTiba}</span>
                    </button>
                  </li>
                );
              })}
              {!menunggu.length && <li className="p-3 text-redup">{k.siap ? "Tidak ada pengiriman yang menunggu." : "Memuat…"}</li>}
            </ul>
          </>
        )}

        {dipilih && !tersimpan && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Periksa barang yang tiba</h2>
            <DaftarPeriksa baris={[
              { label: "Kode", nilai: <span className="font-mono">{dipilih.data.kode}</span> },
              { label: "Toko", nilai: toko ? `${toko.nama} (Kampung ${toko.kampung})` : "Toko" },
              { label: "Barang", nilai: <ul>{dipilih.data.barang.map((b) => <li key={b.barangId}>{k.barang.get(b.barangId)?.nama ?? b.barangId} {b.jumlah} {k.barang.get(b.barangId)?.satuan}</li>)}</ul> },
              { label: "Jadwal tiba", nilai: <>{dipilih.data.jadwalTiba}{" "}
                {terlambat ? <Tag nada="waspada">Terlambat</Tag> : <Tag nada="sukses">Tepat waktu</Tag>}</> },
            ]} />
            <Pilihan id="mutu" legend="Bagaimana keadaan barangnya?" nilai={mutu} onChange={setMutu}
              opsi={[
                { nilai: "baik", label: "Baik dan lengkap" },
                { nilai: "rusak", label: "Ada yang rusak", ket: "Basah, pecah, kemasan sobek" },
                { nilai: "kurang", label: "Jumlahnya kurang" },
              ]} galat={galat.find((g) => g.id === "mutu")?.pesan} />
            {mutu && mutu !== "baik" && (
              <div className={cx("mb-5", galatCatatan && "border-l-4 border-bahaya pl-4")}>
                <label htmlFor="catatan" className="block text-lg font-semibold">Apa yang {mutu}?</label>
                <p id="catatan-petunjuk" className="text-redup">Contoh: beras 2 karung basah</p>
                {galatCatatan && <p className="font-semibold text-bahaya">{galatCatatan}</p>}
                <textarea id="catatan" rows={3} maxLength={500} value={catatan} onChange={(e) => setCatatan(e.target.value)}
                  aria-describedby="catatan-petunjuk" aria-invalid={!!galatCatatan || undefined}
                  className={cx("mt-1 block w-full rounded-lg border-2 bg-kartu p-3 text-lg", galatCatatan ? "border-bahaya" : "border-teks")} />
              </div>
            )}
            <Tombol className="w-full" onClick={simpan}><PackageCheck aria-hidden /> Simpan penerimaan</Tombol>
          </>
        )}

        {dipilih && tersimpan && (
          <>
            <PanelSelesai judul="Penerimaan tercatat">{dipilih.data.kode}</PanelSelesai>
            <p className="mb-6 text-center">{(() => { const s = statusKirim(dipilih, tersimpan); return <Tag nada={s.nada}>{s.teks}</Tag>; })()}</p>
            <div className="grid gap-3">
              <Tombol onClick={kembali}>Terima pengiriman lain</Tombol>
              <Tombol varian="kedua" onClick={() => pindah("/")}>Ke beranda</Tombol>
            </div>
          </>
        )}
      </main>
    </>
  );
}
