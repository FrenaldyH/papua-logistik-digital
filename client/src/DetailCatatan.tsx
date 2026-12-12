// One record with its void form (N6), shared by the field history and the dashboard. The record is never changed:
// voiding adds a `koreksi` event, and a wrong entry is recorded again as a new one.
import { useState } from "react";
import { Ban } from "lucide-react";
import type { Sesi } from "../../shared/types.ts";
import { ALASAN_KOREKSI, alasanTolakBatal, type Keadaan } from "../../shared/rumus.ts";
import { catat } from "./lib/catat.ts";
import { LABEL_JENIS, waktu, type Catatan } from "./lib/catatan.ts";
import { DaftarPeriksa, Pilihan, RingkasanGalat, Tag, Tombol } from "./ui.tsx";

type Alasan = (typeof ALASAN_KOREKSI)[number];

/** Record details, then either who voided it, why it cannot be voided, or the void form. */
export default function DetailCatatan({ c, k, sesi }: { c: Catatan; k: Keadaan; sesi: Sesi }) {
  const [alasan, setAlasan] = useState<Alasan>();
  const [galat, setGalat] = useState<{ id?: string; pesan: string }[]>([]);
  const tolak = alasanTolakBatal(c.e, sesi.pengguna, new Date().toISOString(), [...k.pelunasan, ...k.penerimaan]);

  /** Record the void; the server checks the same rules again on upload. */
  async function batalkan() {
    if (!alasan) return setGalat([{ id: "alasan", pesan: "Pilih alasan pembatalan" }]);
    setGalat([]);
    await catat("koreksi", { refId: c.e.id, alasan }, c.e.kecamatan);
  }

  return (
    <>
      <RingkasanGalat galat={galat} />
      <DaftarPeriksa baris={[
        { label: "Catatan", nilai: <>{LABEL_JENIS[c.e.jenis]} {c.kode && <span className="whitespace-nowrap font-mono">{c.kode}</span>}</> },
        { label: "Isi", nilai: c.rincian },
        { label: "Dicatat", nilai: `${waktu(c.e.dibuatPada)} oleh ${c.e.petugasId}` },
        ...(c.koreksi ? [
          { label: "Status", nilai: <Tag nada="netral" ikon={Ban}>Dibatalkan</Tag> },
          { label: "Alasan", nilai: c.koreksi.data.alasan },
          { label: "Pembatalan", nilai: `${waktu(c.koreksi.dibuatPada)} oleh ${c.koreksi.petugasId}` },
        ] : []),
      ]} />
      {c.koreksi ? <p role="status" className="text-lg">Catatan ini tidak dihitung lagi. Kalau isinya salah, catat ulang dengan data yang benar.</p>
        : tolak ? <p className="text-lg"><strong>Tidak bisa dibatalkan.</strong> {tolak}.</p>
        : <>
          <Pilihan id="alasan" legend="Kenapa dibatalkan?" petunjuk="Pembatalan tidak bisa ditarik kembali, dan tetap terlihat di riwayat."
            nilai={alasan} onChange={setAlasan} opsi={ALASAN_KOREKSI.map((a) => ({ nilai: a, label: a }))} galat={galat[0]?.pesan} />
          <Tombol varian="bahaya" onClick={batalkan}><Ban aria-hidden /> Batalkan catatan</Tombol>
        </>}
    </>
  );
}
