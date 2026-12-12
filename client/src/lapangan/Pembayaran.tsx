// F4 payment status per flow (report G6). Flow "masuk" (resident -> cooperative): unpaid bills, oldest first,
// marked paid by the kader/agent who received the cash. Flow "keluar" (cooperative -> agent): read-only for the
// agent, so they can see how long the cooperative takes to pay them (M2a); finance records it.
import { useMemo, useState } from "react";
import { ScanLine, Wallet } from "lucide-react";
import type { PeristiwaDari, Sesi } from "../../../shared/types.ts";
import { kodeTransaksi, rupiah } from "../../../shared/rumus.ts";
import { catat } from "../lib/catat.ts";
import { useKeadaan } from "../lib/keadaan.ts";
import { PindaiQR } from "../lib/qr.tsx";
import { pindah, useMulaiDariAtas } from "../lib/rute.ts";
import { BilahAtas, DaftarPeriksa, PanelSelesai, RingkasanGalat, Tag, Tombol } from "../ui.tsx";

const HARI_MS = 86_400_000;
const TARGET_HARI = 5; // M2 target: settled within 5 days

/** Whole days since an ISO time. */
const umur = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / HARI_MS);

/** Age tag of an unpaid bill: amber once it passes the M2 target. */
function TagUmur({ hari, lunas }: { hari: number; lunas?: boolean }) {
  if (lunas) return <Tag nada="sukses">Lunas</Tag>;
  return hari > TARGET_HARI
    ? <Tag nada="waspada">{hari} hari · lewat target</Tag>
    : <Tag nada="info">{hari} hari</Tag>;
}

/** Payment screen: list -> check -> done. */
export default function Pembayaran({ sesi }: { sesi: Sesi }) {
  const k = useKeadaan();
  const { kecamatan: kec, id: saya, peran } = sesi.pengguna;
  const [dipilih, setDipilih] = useState<PeristiwaDari<"transaksi">>();
  const [selesai, setSelesai] = useState(false);
  useMulaiDariAtas(selesai || dipilih);
  const [pindai, setPindai] = useState(false);
  const [galat, setGalat] = useState<{ pesan: string }[]>([]);

  const sudahLunas = useMemo(() => new Set(k.pelunasan.map((p) => p.data.refId)), [k.pelunasan]);

  // Flow masuk: this district's unpaid transactions, oldest (most urgent) first.
  const tagihan = useMemo(() => k.transaksi
    .filter((t) => t.kecamatan === kec && !sudahLunas.has(t.id))
    .sort((a, b) => a.dibuatPada.localeCompare(b.dibuatPada)), [k.transaksi, kec, sudahLunas]);

  // Flow keluar: this agent's own shipment commissions, newest first.
  const komisi = useMemo(() => peran !== "agen" ? [] : k.pengiriman
    .filter((p) => p.petugasId === saya)
    .sort((a, b) => b.dibuatPada.localeCompare(a.dibuatPada)).slice(0, 20), [k.pengiriman, peran, saya]);

  /** Find a bill from the code printed under the receipt QR. */
  function hasilPindai(teks: string) {
    setPindai(false);
    const t = k.transaksi.find((x) => kodeTransaksi(x.id) === teks.toUpperCase() && x.kecamatan === kec);
    if (!t) return setGalat([{ pesan: `Struk ${teks} tidak ditemukan di Kecamatan ${kec}` }]);
    if (sudahLunas.has(t.id)) return setGalat([{ pesan: `Struk ${teks} sudah lunas` }]);
    setGalat([]); setDipilih(t);
  }

  /** Record the settlement of the chosen bill. */
  async function tandaiLunas() {
    await catat("pelunasan", { refId: dipilih!.id, alur: "masuk", jumlah: dipilih!.data.total });
    setSelesai(true);
  }

  /** Back to the list (or home from the list). */
  function kembali() {
    setGalat([]);
    if (dipilih) { setDipilih(undefined); setSelesai(false); } else pindah("/");
  }

  const warga = dipilih && k.warga.get(dipilih.data.wargaId);
  return (
    <>
      <BilahAtas judul="Pembayaran" kembali={kembali} />
      <main className="mx-auto max-w-md p-4">
        <RingkasanGalat galat={galat} />

        {!dipilih && (
          <>
            <h2 className="text-2xl font-bold">Tagihan warga belum lunas</h2>
            <p className="mb-4 text-redup">
              {k.siap ? `${tagihan.length} tagihan · ${rupiah(tagihan.reduce((s, t) => s + t.data.total, 0))}. ` : "Memuat… "}
              Target lunas ≤{TARGET_HARI} hari.
            </p>
            {pindai ? <PindaiQR onHasil={hasilPindai} labelManual="Kode struk (T-…)" /> : (
              <Tombol varian="kedua" className="mb-4 w-full" onClick={() => setPindai(true)}><ScanLine aria-hidden /> Pindai struk</Tombol>
            )}
            <ul aria-label="Tagihan belum lunas" className="divide-y divide-garis rounded-lg border border-garis bg-kartu">
              {tagihan.map((t) => (
                <li key={t.id}>
                  {/* Two rows so the code never wraps on a 360px screen */}
                  <button onClick={() => { setGalat([]); setDipilih(t); }}
                    className="flex min-h-14 w-full flex-col gap-1 px-3 py-2 text-left hover:bg-latar">
                    <span className="flex w-full items-baseline justify-between gap-2">
                      <span className="text-lg font-semibold">{k.warga.get(t.data.wargaId)?.nama ?? "Warga"}</span>
                      <span className="whitespace-nowrap font-semibold">{rupiah(t.data.total)}</span>
                    </span>
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="whitespace-nowrap font-mono text-redup">{kodeTransaksi(t.id)}</span>
                      <TagUmur hari={umur(t.dibuatPada)} />
                    </span>
                  </button>
                </li>
              ))}
              {!tagihan.length && <li className="p-3 text-redup">{k.siap ? "Semua tagihan sudah lunas." : "Memuat…"}</li>}
            </ul>

            {peran === "agen" && (
              <section aria-labelledby="judul-komisi" className="mt-8">
                <h2 id="judul-komisi" className="text-2xl font-bold">Komisi saya dari koperasi</h2>
                <p className="mb-4 text-redup">Dibayar oleh bagian keuangan. Umur dihitung sejak pengiriman dicatat.</p>
                <ul className="divide-y divide-garis rounded-lg border border-garis bg-kartu">
                  {komisi.map((p) => (
                    <li key={p.id} className="flex min-h-14 flex-col gap-1 px-3 py-2">
                      <span className="flex w-full items-baseline justify-between gap-2">
                        <span className="whitespace-nowrap font-mono font-semibold">{p.data.kode}</span>
                        <span className="whitespace-nowrap">{rupiah(p.data.komisi)}</span>
                      </span>
                      <span><TagUmur hari={umur(p.dibuatPada)} lunas={sudahLunas.has(p.id)} /></span>
                    </li>
                  ))}
                  {!komisi.length && <li className="p-3 text-redup">{k.siap ? "Belum ada pengiriman yang Anda catat." : "Memuat…"}</li>}
                </ul>
              </section>
            )}
          </>
        )}

        {dipilih && !selesai && (
          <>
            <h2 className="mb-4 text-2xl font-bold">Periksa pembayaran</h2>
            <DaftarPeriksa baris={[
              { label: "Warga", nilai: warga ? `${warga.nama} (${warga.nomor})` : "Warga" },
              { label: "Kode struk", nilai: <span className="font-mono">{kodeTransaksi(dipilih.id)}</span> },
              { label: "Tanggal transaksi", nilai: <>{new Date(dipilih.dibuatPada).toLocaleDateString("id-ID", { dateStyle: "medium" })} <TagUmur hari={umur(dipilih.dibuatPada)} /></> },
              { label: "Jumlah", nilai: <strong>{rupiah(dipilih.data.total)}</strong> },
            ]} />
            <p className="mb-4 text-lg">Tandai lunas hanya setelah uang diterima penuh.</p>
            <Tombol onClick={tandaiLunas} className="w-full"><Wallet aria-hidden /> Tandai lunas · {rupiah(dipilih.data.total)}</Tombol>
          </>
        )}

        {dipilih && selesai && (
          <>
            <PanelSelesai judul="Pembayaran tercatat">{kodeTransaksi(dipilih.id)} · {rupiah(dipilih.data.total)}</PanelSelesai>
            <div className="grid gap-3">
              <Tombol onClick={kembali}>Tagihan lain</Tombol>
              <Tombol varian="kedua" onClick={() => pindah("/")}>Ke beranda</Tombol>
            </div>
          </>
        )}
      </main>
    </>
  );
}
