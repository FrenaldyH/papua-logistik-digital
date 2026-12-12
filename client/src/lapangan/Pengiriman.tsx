// F5/F6 for agents: shipments to village shops with a status tag, and a short wizard
// (shop -> goods -> due date -> check) ending in a printable QR label (ADR-5). The shop confirms on "Terima".
import { useMemo, useState } from "react";
import { Plus, Printer, Truck } from "lucide-react";
import type { PeristiwaDari, Sesi } from "../../../shared/types.ts";
import { pertamaPer, rupiah, tanggalWIT } from "../../../shared/rumus.ts";
import { catat } from "../lib/catat.ts";
import { useKeadaan } from "../lib/keadaan.ts";
import { KodeQR } from "../lib/qr.tsx";
import { pindah, useMulaiDariAtas } from "../lib/rute.ts";
import { BilahAtas, DaftarPeriksa, PanelSelesai, Pilihan, RingkasanGalat, Tag, Tombol, type Nada } from "../ui.tsx";
import { IkonBarang } from "./barang.tsx";

type Kirim = PeristiwaDari<"pengiriman">;
type Terima = PeristiwaDari<"penerimaan">;
type Langkah = "daftar" | "toko" | "barang" | "jadwal" | "periksa" | "label";
const URUTAN: Langkah[] = ["toko", "barang", "jadwal", "periksa"];
const HARI_MS = 86_400_000;

/** Today's date in WIT, the calendar M3 judges lateness on. */
export const hariIniWIT = () => tanggalWIT(new Date().toISOString());

/** Shipment status, judged exactly like M3: late if received after the due date (WIT) or not in good condition. */
export function statusKirim(p: Kirim, r: Terima | undefined): { nada: Nada; teks: string } {
  if (r) {
    if (r.data.mutu !== "baik") return { nada: "bahaya", teks: `Diterima · ${r.data.mutu}` };
    return tanggalWIT(r.dibuatPada) > p.data.jadwalTiba
      ? { nada: "waspada", teks: "Diterima · terlambat" } : { nada: "sukses", teks: "Diterima · tepat waktu" };
  }
  return hariIniWIT() > p.data.jadwalTiba ? { nada: "waspada", teks: "Lewat jadwal" } : { nada: "info", teks: "Dalam perjalanan" };
}

/** Shipment list + creation wizard. */
export default function Pengiriman({ sesi }: { sesi: Sesi }) {
  const k = useKeadaan();
  const kec = sesi.pengguna.kecamatan!;
  const [langkah, setLangkah] = useState<Langkah>("daftar");
  const [tokoId, setTokoId] = useState<string>();
  const [jumlah, setJumlah] = useState<Record<string, string>>({});
  const [jadwal, setJadwal] = useState(() => tanggalWIT(new Date(Date.now() + 3 * HARI_MS).toISOString()));
  const [galat, setGalat] = useState<{ id?: string; pesan: string }[]>([]);
  const [label, setLabel] = useState<{ p: Kirim; baru: boolean }>();
  useMulaiDariAtas(langkah);

  const toko = useMemo(() => [...k.toko.values()].filter((t) => t.kecamatan === kec), [k.toko, kec]);
  const katalog = useMemo(() => [...k.barang.values()].filter((b) => k.tarif.has(b.id)).sort((a, b) => a.nama.localeCompare(b.nama)), [k.barang, k.tarif]);
  const diterima = useMemo(() => pertamaPer(k.penerimaan, (r) => r.data.pengirimanId), [k.penerimaan]);
  const daftar = useMemo(() => k.pengiriman.filter((p) => p.kecamatan === kec)
    .sort((a, b) => b.dibuatPada.localeCompare(a.dibuatPada)).slice(0, 30), [k.pengiriman, kec]);

  const barang = katalog.flatMap((b) => {
    const n = Number(jumlah[b.id] || 0);
    return n > 0 ? [{ barangId: b.id, jumlah: n }] : [];
  });
  // Agent commission follows the published tariff: units shipped x komisiAgen per unit (F3 transparency).
  const komisi = barang.reduce((s, b) => s + b.jumlah * (k.tarif.get(b.barangId)?.komisiAgen ?? 0), 0);

  /** Validate the current step and move to the next. */
  function lanjut() {
    const g: { id?: string; pesan: string }[] = [];
    if (langkah === "toko" && !tokoId) g.push({ id: "toko", pesan: "Pilih toko tujuan" });
    if (langkah === "barang") {
      const salah = katalog.find((b) => jumlah[b.id] && !/^\d{1,4}$/.test(jumlah[b.id]));
      if (salah) g.push({ id: `jml-${salah.id}`, pesan: `Jumlah ${salah.nama} harus angka bulat 0–9999` });
      else if (!barang.length) g.push({ id: `jml-${katalog[0]?.id}`, pesan: "Isi jumlah paling sedikit satu barang" });
    }
    if (langkah === "jadwal" && !(jadwal >= hariIniWIT())) g.push({ id: "jadwal", pesan: "Tanggal tiba tidak boleh sebelum hari ini" });
    setGalat(g);
    if (!g.length) setLangkah(URUTAN[URUTAN.indexOf(langkah) + 1]);
  }

  /** Record the shipment and show its label. */
  async function simpan() {
    // Random code: devices create shipments offline, so a shared counter is not possible.
    const kode = `KRM-${kec}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const p = await catat("pengiriman", { kode, tokoId: tokoId!, barang, jadwalTiba: jadwal, komisi }) as Kirim;
    setLabel({ p, baru: true });
    setLangkah("label");
  }

  /** Start a new shipment from a clean form. */
  function mulai() {
    setTokoId(undefined); setJumlah({}); setGalat([]);
    setJadwal(tanggalWIT(new Date(Date.now() + 3 * HARI_MS).toISOString()));
    setLangkah("toko");
  }

  /** Back one step, to the list, or home. */
  function kembali() {
    setGalat([]);
    const i = URUTAN.indexOf(langkah);
    if (langkah === "daftar") pindah("/");
    else setLangkah(i > 0 ? URUTAN[i - 1] : "daftar");
  }

  const namaToko = (id: string) => k.toko.get(id);
  const ringkasBarang = (xs: { barangId: string; jumlah: number }[]) =>
    xs.map((b) => `${k.barang.get(b.barangId)?.nama ?? b.barangId} ${b.jumlah} ${k.barang.get(b.barangId)?.satuan ?? ""}`).join(", ");
  const tglPanjang = (tgl: string) => new Date(`${tgl}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      <BilahAtas judul={langkah === "daftar" ? "Pengiriman" : langkah === "label" ? "Label Pengiriman" : "Pengiriman Baru"} kembali={kembali} />
      <main className="mx-auto max-w-md p-4">
        {URUTAN.includes(langkah) && <p className="mb-1 text-redup">Langkah {URUTAN.indexOf(langkah) + 1} dari {URUTAN.length}</p>}
        <RingkasanGalat galat={galat} />

        {langkah === "daftar" && (
          <>
            <Tombol className="mb-5 w-full" onClick={mulai}><Plus aria-hidden /> Buat pengiriman</Tombol>
            <h2 className="mb-2 text-2xl font-bold">Pengiriman terakhir</h2>
            <ul aria-label="Daftar pengiriman" className="divide-y divide-garis rounded-lg border border-garis bg-kartu">
              {daftar.map((p) => {
                const s = statusKirim(p, diterima.get(p.id));
                return (
                  <li key={p.id}>
                    <button onClick={() => { setLabel({ p, baru: false }); setLangkah("label"); }}
                      className="flex min-h-14 w-full flex-col gap-1 px-3 py-2 text-left hover:bg-latar">
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="font-mono font-semibold">{p.data.kode}</span>
                        <Tag nada={s.nada}>{s.teks}</Tag>
                      </span>
                      <span className="text-redup">{namaToko(p.data.tokoId)?.nama ?? "Toko"} · tiba {p.data.jadwalTiba}</span>
                    </button>
                  </li>
                );
              })}
              {!daftar.length && <li className="p-3 text-redup">{k.siap ? "Belum ada pengiriman." : "Memuat…"}</li>}
            </ul>
          </>
        )}

        {langkah === "toko" && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Kirim ke toko mana?</h2>
            <Pilihan id="toko" legend="Toko tujuan" nilai={tokoId} onChange={setTokoId}
              opsi={toko.map((t) => ({ nilai: t.id, label: t.nama, ket: `Kampung ${t.kampung}` }))}
              galat={galat.find((g) => g.id === "toko")?.pesan} />
            <Tombol className="w-full" onClick={lanjut}>Lanjut</Tombol>
          </>
        )}

        {langkah === "barang" && (
          <>
            <h2 className="text-2xl font-bold">Barang apa saja?</h2>
            <p className="mb-4 text-redup">Kosongkan barang yang tidak dikirim.</p>
            <ul className="mb-5 space-y-2">
              {katalog.map((b) => {
                const pesan = galat.find((g) => g.id === `jml-${b.id}`)?.pesan;
                return (
                  <li key={b.id} className={`flex items-center gap-3 rounded-xl border-2 bg-kartu p-2 ${pesan ? "border-bahaya" : "border-garis"}`}>
                    <IkonBarang ikon={b.ikon} />
                    <label htmlFor={`jml-${b.id}`} className="flex-1 text-lg font-semibold leading-tight">
                      {b.nama}<span className="block text-base font-normal text-redup">{b.satuan}</span>
                    </label>
                    <input id={`jml-${b.id}`} inputMode="numeric" pattern="[0-9]*" value={jumlah[b.id] ?? ""} placeholder="0"
                      aria-invalid={!!pesan || undefined} onChange={(e) => setJumlah((j) => ({ ...j, [b.id]: e.target.value.trim() }))}
                      className="min-h-12 w-24 rounded-lg border-2 border-teks bg-kartu px-3 text-right text-lg" />
                  </li>
                );
              })}
            </ul>
            <Tombol className="w-full" onClick={lanjut}>Lanjut</Tombol>
          </>
        )}

        {langkah === "jadwal" && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Kapan dijadwalkan tiba?</h2>
            <div className={galat.length ? "mb-5 border-l-4 border-bahaya pl-4" : "mb-5"}>
              <label htmlFor="jadwal" className="block text-lg font-semibold">Tanggal tiba di toko</label>
              <p className="text-redup">Pengiriman dinilai terlambat bila diterima setelah tanggal ini.</p>
              {galat[0] && <p className="font-semibold text-bahaya">{galat[0].pesan}</p>}
              <input id="jadwal" type="date" value={jadwal} min={hariIniWIT()} onChange={(e) => setJadwal(e.target.value)}
                className="mt-1 block min-h-12 w-full rounded-lg border-2 border-teks bg-kartu px-3 text-lg" />
            </div>
            <Tombol className="w-full" onClick={lanjut}>Lanjut</Tombol>
          </>
        )}

        {langkah === "periksa" && tokoId && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Periksa pengiriman</h2>
            <DaftarPeriksa baris={[
              { label: "Toko", nilai: `${namaToko(tokoId)?.nama} (Kampung ${namaToko(tokoId)?.kampung})`, ubah: () => setLangkah("toko") },
              { label: "Barang", nilai: ringkasBarang(barang), ubah: () => setLangkah("barang") },
              { label: "Jadwal tiba", nilai: tglPanjang(jadwal), ubah: () => setLangkah("jadwal") },
              { label: "Komisi agen", nilai: <>{rupiah(komisi)}<span className="block text-base text-redup">Jumlah barang × komisi agen pada tarif</span></> },
            ]} />
            <Tombol className="w-full" onClick={simpan}><Truck aria-hidden /> Simpan dan buat label</Tombol>
          </>
        )}

        {langkah === "label" && label && (
          <>
            {label.baru && <div className="print:hidden"><PanelSelesai judul="Pengiriman tercatat">Tempel label ini di kemasan.</PanelSelesai></div>}
            <section aria-label="Label pengiriman" className="mb-6 flex flex-col items-center rounded-xl border-2 border-dashed border-teks bg-kartu p-4 text-center">
              <KodeQR teks={label.p.data.kode} label={`Kode QR pengiriman ${label.p.data.kode}`} ukuran={200} />
              <p className="mt-1 font-mono text-2xl font-bold tracking-wider">{label.p.data.kode}</p>
              <p className="mt-2 text-lg font-semibold">{namaToko(label.p.data.tokoId)?.nama} · Kampung {namaToko(label.p.data.tokoId)?.kampung}</p>
              <p>Tiba: {tglPanjang(label.p.data.jadwalTiba)}</p>
              <p className="text-redup">{ringkasBarang(label.p.data.barang)}</p>
              {!label.baru && (() => { const s = statusKirim(label.p, diterima.get(label.p.id)); return <Tag nada={s.nada} className="mt-3 print:hidden">{s.teks}</Tag>; })()}
            </section>
            <div className="grid gap-3 print:hidden">
              <Tombol onClick={() => window.print()}><Printer aria-hidden /> Cetak label</Tombol>
              <Tombol varian="kedua" onClick={() => setLangkah("daftar")}>Ke daftar pengiriman</Tombol>
            </div>
          </>
        )}
      </main>
    </>
  );
}
