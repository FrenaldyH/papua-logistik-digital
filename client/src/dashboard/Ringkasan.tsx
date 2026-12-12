// F7 overview: MOV indicators M1-M5 against baseline and target, plus the four supporting indicators.
// Each is one value against one limit, so the form is a stat tile with a progress track, not a chart.
import { useMemo } from "react";
import { KECAMATAN } from "../../../shared/types.ts";
import { BASELINE_BIAYA_PER_TRANSAKSI, hitungKpi, rupiah, type NilaiKpi, type StatusKpi } from "../../../shared/rumus.ts";
import { Tag, type Nada } from "../ui.tsx";
import { Kartu, Kepala, Lintasan, angka, type PropHalaman } from "./bagian.tsx";

const STATUS: Record<StatusKpi, { nada: Nada; teks: string }> = {
  tercapai: { nada: "sukses", teks: "Tercapai" },
  membaik: { nada: "info", teks: "Membaik" },
  belum: { nada: "bahaya", teks: "Belum tercapai" },
  kosong: { nada: "netral", teks: "Belum ada data" },
};
const DASAR: Record<string, string> = {
  M1: "sampel hitung fisik", M2: "pelunasan", M3: "pengiriman diterima", M4: "warga terdaftar", M5: "transaksi, 3 bulan biaya terakhir",
};

/** "6,6%" or "4,4 hari". */
const tulis = (n: number | null, satuan: NilaiKpi["satuan"]) => (n === null ? "–" : angka(n) + (satuan === "%" ? "%" : " hari"));
/** Share of the way from baseline to target; null when they are equal (M5). */
const kemajuan = (x: NilaiKpi) => (x.nilai === null || x.baseline === x.target ? null : ((x.nilai - x.baseline) / (x.target - x.baseline)) * 100);

/** One MOV indicator. `rinci` holds the per-flow parts of M2. */
function KartuKpi({ x, rinci }: { x: NilaiKpi; rinci: NilaiKpi[] }) {
  const s = STATUS[x.status];
  const maju = kemajuan(x);
  return (
    <li data-kpi={x.kode} className="flex flex-col rounded-xl border border-garis bg-kartu p-5">
      <p className="font-semibold"><span className="text-redup">{x.kode}</span> {x.nama}</p>
      <p className="my-1 text-4xl font-bold" data-nilai>{tulis(x.nilai, x.satuan)}</p>
      <p className="mb-3"><Tag nada={s.nada}>{s.teks}</Tag></p>
      {rinci.length > 0 && (
        <ul className="mb-3 text-base">
          {rinci.map((r) => <li key={r.kode} data-kpi={r.kode} className="flex justify-between gap-3">
            {/* The target applies to each flow, so a good average must not hide a flow that misses it */}
            <span className="text-redup">{r.nama.replace("Pembayaran ", "")}{(r.nilai ?? 0) > r.target && <span className="block font-semibold text-waspada">Di atas target</span>}</span>
            <strong data-nilai className="whitespace-nowrap">{tulis(r.nilai, r.satuan)}</strong></li>)}
        </ul>
      )}
      <div className="mt-auto">
        {maju !== null && <Lintasan persen={maju} nada={s.nada} label={`Kemajuan ${x.kode} dari baseline ke target`} />}
        <p className="mt-1 flex flex-wrap justify-between gap-x-3 text-base text-redup">
          <span>Baseline {tulis(x.baseline, x.satuan)}</span><span>Target {x.arah === "turun" ? "≤" : "≥"}{tulis(x.target, x.satuan)}</span>
        </p>
        <p className="text-base text-redup">Dari {angka(x.n)} {DASAR[x.kode]}</p>
      </div>
    </li>
  );
}

/** KPI overview page. */
export default function Ringkasan({ k, kecamatan, saring, status }: PropHalaman) {
  const hasil = useMemo(() => hitungKpi(k, {
    sekarang: new Date(), kecamatan, baselineBiayaPerTransaksi: BASELINE_BIAYA_PER_TRANSAKSI,
    jumlahAgen: KECAMATAN.filter((x) => !kecamatan || x === kecamatan).reduce((s, x) => s + (status?.jumlahAgen[x] ?? 0), 0),
  }), [k, kecamatan, status]);
  const utama = hasil.mov.filter((x) => x.kode.length === 2); // M1..M5; M2a/M2b are shown inside M2
  return (
    <>
      <Kepala judul="Indikator MOV" ket="30 hari terakhir, dihitung dari catatan yang sudah sampai di server.">{saring}</Kepala>
      <ul aria-label="Indikator M1 sampai M5" className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {utama.map((x) => <KartuKpi key={x.kode} x={x} rinci={x.kode === "M2" ? hasil.mov.filter((y) => y.kode.length === 3) : []} />)}
      </ul>
      <Kartu judul="Indikator pendukung">
        <ul className="divide-y divide-garis">
          {hasil.pendukung.map((x) => {
            const s = STATUS[x.status];
            return (
              <li key={x.kode} data-kpi={x.kode} className="grid items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[1fr_10rem_5rem_11rem]">
                <span>{x.nama}<span className="block text-base text-redup">Target ≥{tulis(x.target, x.satuan)}</span></span>
                <Lintasan persen={kemajuan(x) ?? 0} nada={s.nada} label={`Kemajuan ${x.nama} ke target`} />
                <strong data-nilai className="sm:text-right">{tulis(x.nilai, x.satuan)}</strong>
                <span><Tag nada={s.nada}>{s.teks}</Tag></span>
              </li>
            );
          })}
        </ul>
      </Kartu>
      <p className="mt-4 text-base text-redup">
        M5 memakai baseline {rupiah(BASELINE_BIAYA_PER_TRANSAKSI)} per transaksi. Angka ini asumsi sampai studi baseline selesai.
      </p>
    </>
  );
}
