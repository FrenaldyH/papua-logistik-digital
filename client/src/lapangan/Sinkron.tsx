// F9 sync screen: last successful sync, what is still waiting on this phone, and what the node refused (with
// its reason), so field staff can see that nothing is lost and report rejected records.
import { useLiveQuery } from "dexie-react-hooks";
import { RefreshCw } from "lucide-react";
import type { Jenis } from "../../../shared/types.ts";
import { DITOLAK, TERKIRIM, bacaMeta, db } from "../lib/db.ts";
import { pindah } from "../lib/rute.ts";
import { sinkron, useStatusSinkron } from "../lib/sync.ts";
import { BadgeKoneksi, BilahAtas, DaftarPeriksa, Tag, Tombol } from "../ui.tsx";

const LABEL: Partial<Record<Jenis, string>> = {
  warga: "Warga baru", transaksi: "Transaksi", pelunasan: "Pelunasan", pengiriman: "Pengiriman",
  penerimaan: "Penerimaan barang", koreksi: "Koreksi",
  hitungFisik: "Hitung fisik", biayaOperasional: "Biaya operasional", tarif: "Tarif",
};
const waktu = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

/** Sync status and the device's outbox. */
export default function Sinkron() {
  const s = useStatusSinkron();
  // Both start undefined (still loading): never claim "nothing pending" before IndexedDB answered.
  const terakhir = useLiveQuery(() => bacaMeta<string>("terakhirSinkron").then((t) => t ?? null), []);
  const belumSelesai = useLiveQuery(() => db.peristiwa.where("status").notEqual(TERKIRIM).toArray(), []);
  const ditolak = (belumSelesai ?? []).filter((b) => b.status === DITOLAK);
  const tertunda = (belumSelesai ?? []).filter((b) => b.status !== DITOLAK);

  // Pending records counted per kind, e.g. "Transaksi: 2".
  const hitung: Partial<Record<Jenis, number>> = {};
  for (const b of tertunda) hitung[b.jenis] = (hitung[b.jenis] ?? 0) + 1;
  const perJenis = Object.entries(hitung).map(([j, n]) => `${LABEL[j as Jenis] ?? j}: ${n}`);

  return (
    <>
      <BilahAtas judul="Sinkron" kembali={() => pindah("/")} />
      <main className="mx-auto max-w-md p-4">
        <div className="mb-4"><BadgeKoneksi /></div>
        {s.galat && <p className="mb-4 text-lg">{s.galat}</p>}
        <DaftarPeriksa baris={[
          { label: "Terakhir berhasil sinkron", nilai: terakhir === undefined ? "Memuat…" : terakhir ? waktu(terakhir) : "Belum pernah" },
          { label: "Belum terkirim", nilai: !belumSelesai ? "Memuat…" : tertunda.length ?<>{tertunda.length} catatan<span className="block text-base text-redup">{perJenis.join(" · ")}</span></> : "Tidak ada" },
        ]} />
        <Tombol className="w-full" disabled={s.sedang || !s.online} onClick={() => sinkron()}>
          <RefreshCw aria-hidden className={s.sedang ? "animate-spin" : undefined} /> {s.sedang ? "Menyinkronkan…" : "Sinkron sekarang"}
        </Tombol>
        {!s.online && <p className="mt-2 text-redup">Tidak ada sinyal. Catatan tetap tersimpan di perangkat ini dan terkirim otomatis saat sinyal kembali.</p>}

        {ditolak.length > 0 && (
          <section aria-labelledby="judul-ditolak" className="mt-8">
            <h2 id="judul-ditolak" className="text-2xl font-bold">Ditolak server ({ditolak.length})</h2>
            <p className="mb-3 text-redup">Catatan ini tidak dihitung. Laporkan ke admin koperasi.</p>
            <ul className="divide-y divide-garis rounded-lg border border-garis bg-kartu">
              {ditolak.map((b) => (
                <li key={b.id} className="p-3">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{LABEL[b.jenis] ?? b.jenis}</span>
                    <Tag nada="bahaya">Ditolak</Tag>
                  </span>
                  <span className="block text-redup">{waktu(b.e.dibuatPada)}</span>
                  <span className="block">Alasan: {b.alasan ?? "tidak disebutkan"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
