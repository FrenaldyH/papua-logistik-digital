// N6 for field staff: their own recent records, with the option to void a mistake within 24 hours.
import { useMemo, useState } from "react";
import { Ban } from "lucide-react";
import type { Sesi } from "../../../shared/types.ts";
import DetailCatatan from "../DetailCatatan.tsx";
import { LABEL_JENIS, susunCatatan, waktu } from "../lib/catatan.ts";
import { useKeadaan } from "../lib/keadaan.ts";
import { pindah, useMulaiDariAtas } from "../lib/rute.ts";
import { BilahAtas, Tag } from "../ui.tsx";

const BATAS = 50; // older records are handled by the cooperative office

/** List of own records -> detail. */
export default function Riwayat({ sesi }: { sesi: Sesi }) {
  const k = useKeadaan();
  const [id, setId] = useState<string>(); // by id, so the detail follows changes such as its own voiding
  useMulaiDariAtas(id);
  const milik = useMemo(() => susunCatatan(k).filter((c) => c.e.petugasId === sesi.pengguna.id).slice(0, BATAS), [k, sesi]);
  const dipilih = milik.find((c) => c.e.id === id);

  return (
    <>
      <BilahAtas judul="Riwayat" kembali={() => (dipilih ? setId(undefined) : pindah("/"))} />
      <main className="mx-auto max-w-md p-4">
        {dipilih ? <DetailCatatan key={dipilih.e.id} c={dipilih} k={k} sesi={sesi} /> : (
          <>
            <h2 className="text-2xl font-bold">Catatan saya</h2>
            <p className="mb-4 text-redup">Salah catat? Ketuk catatannya untuk membatalkan, paling lama 24 jam setelah dicatat.</p>
            <ul aria-label="Catatan saya" className="divide-y divide-garis rounded-lg border border-garis bg-kartu">
              {milik.map((c) => (
                <li key={c.e.id}>
                  <button onClick={() => setId(c.e.id)} className="flex min-h-14 w-full flex-col gap-1 px-3 py-2 text-left hover:bg-latar">
                    <span className="flex w-full flex-wrap items-baseline justify-between gap-x-2">
                      <span className="text-lg font-semibold">{LABEL_JENIS[c.e.jenis]}</span>
                      <span className="whitespace-nowrap font-mono text-redup">{c.kode}</span>
                    </span>
                    <span>{c.rincian}</span>
                    <span className="flex w-full flex-wrap items-center justify-between gap-2 text-redup">
                      {waktu(c.e.dibuatPada)}{c.koreksi && <Tag nada="netral" ikon={Ban}>Dibatalkan</Tag>}
                    </span>
                  </button>
                </li>
              ))}
              {!milik.length && <li className="p-3 text-redup">{k.siap ? "Belum ada catatan." : "Memuat…"}</li>}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
