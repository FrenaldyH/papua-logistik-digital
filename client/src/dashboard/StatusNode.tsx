// District nodes as seen by central: last contact, and how much of their data arrived within 24 hours (N2).
import { useMemo } from "react";
import { KECAMATAN } from "../../../shared/types.ts";
import { BASELINE_BIAYA_PER_TRANSAKSI, hitungKpi } from "../../../shared/rumus.ts";
import { Tag, type Nada } from "../ui.tsx";
import { Kepala, Tabel, angka, type PropHalaman } from "./bagian.tsx";

/** Contact status of one node. */
function kontak(iso: string | null): { nada: Nada; teks: string } {
  if (!iso) return { nada: "netral", teks: "Belum pernah terhubung" };
  return Date.now() - Date.parse(iso) <= 86_400_000 ? { nada: "sukses", teks: "Terhubung" } : { nada: "waspada", teks: "Lebih dari 24 jam" };
}

/** Node status page. */
export default function StatusNode({ k, status }: PropHalaman) {
  const p3 = useMemo(() => Object.fromEntries(KECAMATAN.map((x) =>
    [x, hitungKpi(k, { sekarang: new Date(), kecamatan: x, baselineBiayaPerTransaksi: BASELINE_BIAYA_PER_TRANSAKSI }).pendukung[2]])), [k]);
  return (
    <>
      <Kepala judul="Node kecamatan" ket="Node mengirim data ke pusat setiap menit selama ada koneksi. Saat terputus, node tetap melayani HP di kecamatannya." />
      {!status && <p>Server tidak terjangkau, status node belum bisa dibaca.</p>}
      {status?.peran === "node" && <p>Anda terhubung ke node Kecamatan {status.kecamatan}. Status semua node hanya ada di server pusat.</p>}
      {status?.node && (
        <Tabel nama="Status node" kosong="" kolom={[{ judul: "Node" }, { judul: "Status" }, { judul: "Kontak terakhir" }, { judul: "Tersinkron ≤24 jam (30 hari)", kanan: true }]}>
          {KECAMATAN.map((x) => {
            const iso = status.node![x], s = kontak(iso), n = p3[x].nilai;
            return (
              <tr key={x}>
                <th scope="row" className="text-left">Kecamatan {x}</th>
                <td><Tag nada={s.nada}>{s.teks}</Tag></td>
                <td>{iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "–"}</td>
                <td className="text-right">{n === null ? "–" : `${angka(n)}%`} <span className="text-redup">(target ≥98%)</span></td>
              </tr>
            );
          })}
        </Tabel>
      )}
    </>
  );
}
