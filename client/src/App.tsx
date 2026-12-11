// Top-level screen choice: login, field app (kader/agen/toko) or management dashboard (staff roles).
import { useState } from "react";
import type { Sesi } from "../../shared/types.ts";
import { useSesi, keluar } from "./lib/sesi.ts";
import { useRute } from "./lib/rute.ts";
import Login from "./Login.tsx";
import Beranda, { MENU_PERAN } from "./lapangan/Beranda.tsx";
import RegistrasiWarga from "./lapangan/RegistrasiWarga.tsx";
import Transaksi from "./lapangan/Transaksi.tsx";
import Pembayaran from "./lapangan/Pembayaran.tsx";
import Pengiriman from "./lapangan/Pengiriman.tsx";
import Terima from "./lapangan/Terima.tsx";
import Sinkron from "./lapangan/Sinkron.tsx";
import { BadgeKoneksi, BilahAtas, RingkasanGalat, Tombol } from "./ui.tsx";

/** Field app router. A screen opens only if the role's menu contains it; anything else shows home. */
function AppLapangan({ sesi }: { sesi: Sesi }) {
  const rute = useRute();
  const [, bagian, param] = rute.split("/"); // "/transaksi/<wargaId>" -> ["", "transaksi", "<wargaId>"]
  if (!(MENU_PERAN[sesi.pengguna.peran] ?? []).includes(bagian)) return <Beranda sesi={sesi} />;
  switch (bagian) {
    case "warga": return <RegistrasiWarga sesi={sesi} />;
    case "transaksi": return <Transaksi key={param ?? ""} sesi={sesi} wargaIdAwal={param} />;
    case "pembayaran": return <Pembayaran sesi={sesi} />;
    case "pengiriman": return <Pengiriman sesi={sesi} />;
    case "terima": return <Terima sesi={sesi} />;
    case "sinkron": return <Sinkron />;
    default: return <Beranda sesi={sesi} />;
  }
}

/** Temporary page for staff roles until the dashboard is built. */
function Dashboard({ sesi }: { sesi: Sesi }) {
  const [galat, setGalat] = useState<string | null>(null);
  return (
    <>
      <BilahAtas judul="Dashboard PapuaLogistik" />
      <main className="mx-auto max-w-3xl p-6">
        <RingkasanGalat galat={galat ? [{ pesan: galat }] : []} />
        <p className="text-2xl font-bold">Halo, {sesi.pengguna.nama}</p>
        <div className="my-4"><BadgeKoneksi /></div>
        <p className="mb-6 text-lg">Dashboard indikator MOV (M1–M5) sedang dibuat.</p>
        <Tombol varian="kedua" onClick={() => keluar().catch((e: Error) => setGalat(e.message))}>Keluar</Tombol>
      </main>
    </>
  );
}

/** Root component. */
export default function App() {
  const sesi = useSesi();
  if (sesi === undefined) return null; // first IndexedDB read, a few milliseconds
  if (sesi === null) return <Login />;
  return MENU_PERAN[sesi.pengguna.peran] ? <AppLapangan sesi={sesi} /> : <Dashboard sesi={sesi} />;
}
